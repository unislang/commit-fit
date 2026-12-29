/** @file Prioritize review evidence along first-parent histories and track measured simplifications. */

import {
  defaults,
  findPattern,
  type Commit,
  type Finding,
  type Complexity,
} from '@commit-fit/domain'

export type Priority = 'High' | 'Elevated' | 'Review' | 'Context'
export const priorities = [
  'High',
  'Elevated',
  'Review',
  'Context',
] as const satisfies readonly Priority[]
type Occurrence = { id: string; count: number }
export type ReviewItem = Finding & {
  id: string
  priority: Priority
  reason: string
  previous?: string
  later?: { id: string; after: number }
  occurrences: number
}
export type Reduction = {
  id: string
  fileDelta: number
  path: string
  symbol: string
  before: number
  after: number
  delta: number
}

const defects = new Set(['DIFF defect signal', 'Defect signal', 'Follow-up'])

/**
 * Explain whether evidence warrants attention ahead of routine review.
 * @param finding - Production finding and optional measurement.
 * @param prior - Previous occurrence of the same rule and location.
 * @param threshold - Configured complexity threshold.
 * @returns Reason for elevating the item, when applicable.
 */
function elevatedReason(
  finding: Finding,
  prior: Occurrence | undefined,
  threshold: number,
) {
  if (prior) return 'The same rule was observed here on an earlier revision.'
  if (defects.has(finding.rule))
    return 'Check the defect or follow-up evidence against the diff.'
  if (
    finding.rule === 'Complexity increase' &&
    (finding.location?.after ?? 0) >= threshold
  )
    return 'Complexity increased to or above the configured threshold.'
  return undefined
}

/**
 * Explain the most important reason for reviewing an observation.
 * @param finding - Measurement or review evidence.
 * @param prior - Nearest matching observation on the same first-parent chain.
 * @param threshold - Configured high-complexity threshold.
 * @returns Ordered priority and its human-readable rationale.
 */
function classify(
  finding: Finding,
  prior: Occurrence | undefined,
  threshold: number,
): [Priority, string] {
  if (finding.severity === 'high')
    return ['High', 'High-severity evidence. Verify the impact first.']
  const { location, rule } = finding
  if (location?.test)
    return ['Context', 'Review the test setup and its effect on coverage.']
  const guidance = findPattern(rule)?.review
  if (guidance) return ['Review', guidance]
  const reason = elevatedReason(finding, prior, threshold)
  if (reason) return ['Elevated', reason]
  if (location?.basis === 'pattern')
    return ['Review', 'Only a text match was available. Verify the source.']
  return ['Review', 'Inspect the change and its test coverage.']
}

/**
 * Identify a repeat conservatively by rule, path and optional function.
 * @param finding - Source-linked finding or unlocated commit observation.
 * @returns Stable evidence identity, absent for commit-wide findings.
 */
function identity(finding: Finding) {
  const { location } = finding
  if (location?.symbol && !named(location.symbol)) return
  return (
    location && JSON.stringify([finding.rule, location.path, location.symbol])
  )
}

/**
 * Separate each revision's first-parent children from roots and incomplete scan boundaries.
 * @param commits - Parent-first revisions.
 * @returns Forest indexed by the first parent of each child.
 */
function firstParents(commits: readonly Commit[]) {
  const children = new Map<string, Commit[]>()
  const roots: Commit[] = []
  for (const c of commits) {
    if (children.has(c.id)) continue
    const parent = c.parents[0]
    const siblings = parent && children.get(parent)
    if (siblings) siblings.push(c)
    else roots.push(c)
    children.set(c.id, [])
  }
  return { children, roots }
}

/**
 * Apply one revision's distinct evidence and retain the prior values needed at a fork.
 * @param current - Revision to record after visiting its findings.
 * @param prior - Active lookup for the current traversal path.
 * @returns An undo operation to run before visiting any siblings.
 */
function recordRevision(current: Commit, prior: Map<string, Occurrence>) {
  const restore = new Map<string, Occurrence | undefined>()
  for (const item of [
    ...(current.baseline?.findings ?? []),
    ...current.findings,
  ]) {
    const key = identity(item)
    if (!key || restore.has(key)) continue
    const prev = prior.get(key)
    restore.set(key, prev)
    prior.set(key, { id: current.id, count: (prev?.count ?? 0) + 1 })
  }
  return () => {
    for (const [key, previous] of restore) {
      if (previous) prior.set(key, previous)
      else prior.delete(key)
    }
  }
}

/**
 * Walk parent-first revisions without sharing evidence between sibling branches.
 * @param commits - Selected changes in Git topological order, parents first.
 * @param visit - Callback seeing only earlier observations on this first-parent chain.
 */
function walk(
  commits: readonly Commit[],
  visit: (c: Commit, prior: ReadonlyMap<string, Occurrence>) => void,
) {
  const { children, roots } = firstParents(commits)
  const prior = new Map<string, Occurrence>()
  const stack: (Commit | (() => void))[] = [...roots]
  for (let current = stack.pop(); current; current = stack.pop()) {
    if (typeof current === 'function') {
      current()
      continue
    }
    visit(current, prior)
    const undo = recordRevision(current, prior)
    if (stack.length) stack.push(undo)
    for (const child of children.get(current.id) ?? []) stack.push(child)
  }
}

/**
 * Reject ordinal and anonymous identities that can shift when a callback is inserted.
 * @param symbol - Lexically qualified parser label.
 * @returns Whether a descriptive name is available for comparison.
 */
export function named(symbol: string) {
  return !symbol.includes('(') && !symbol.includes(' #')
}

/**
 * Identify reductions in surviving functions, avoiding credit for removals or renames.
 * @param commits - Analyzed revisions.
 * @param threshold - Minimum prior complexity for a reduction to be highlighted.
 * @returns Largest measured reductions first.
 */
function reductions(commits: readonly Commit[], threshold: number) {
  const improved: Reduction[] = []
  for (const c of commits) {
    if (c.parents.length !== 1) continue
    for (const file of c.files) {
      if (!file.complexity) continue
      for (const fn of file.complexity.functions) {
        if (
          fn.before >= threshold &&
          fn.delta < 0 &&
          fn.after > 0 &&
          named(fn.name)
        )
          improved.push({
            id: c.id,
            fileDelta: file.complexity.delta,
            path: file.path,
            symbol: fn.name,
            before: fn.before,
            after: fn.after,
            delta: fn.delta,
          })
      }
    }
  }
  return improved.sort((a, b) => a.delta - b.delta)
}

type Change = { id: string; before: number; after: number }
type Reductions = Map<string, { id: string; after: number }>

/**
 * Carry the latest score backward through matching before and after values for one path.
 * @param id - Revision that produced the earlier result.
 * @param path - Repository-relative file name.
 * @param measured - Complexity changes for this source file.
 * @param next - Starting score and most recent outcome of each continuous series.
 * @param later - Index of reductions to extend.
 * @returns The function measurements visible from the parent.
 */
function compareFile(
  id: string,
  path: string,
  measured: Complexity,
  next: Map<string, Change>,
  later: Reductions,
) {
  for (const fn of measured.functions) {
    if (!named(fn.name)) continue
    const change = next.get(fn.name)
    const outcome =
      change && fn.after > 0 && change.before === fn.after
        ? change
        : { id, after: fn.after }
    if (outcome.after > 0 && outcome.after < fn.after)
      later.set(JSON.stringify([id, path, fn.name]), {
        id: outcome.id,
        after: outcome.after,
      })
    next.set(fn.name, {
      id: outcome.id,
      before: fn.before,
      after: outcome.after,
    })
  }
  return next
}

/**
 * Index the latest connected change in a named function on the tip's linear history.
 * Stop at a merge or missing parent. A skipped file or removal breaks continuity.
 * @param commits - Analyzed revisions in parent-first order.
 * @returns Subsequent measurements keyed by the earlier revision, path and name.
 */
function followups(commits: readonly Commit[]) {
  const paths = new Map<string, Map<string, Change>>()
  const later: Reductions = new Map()
  let id = commits.at(-1)?.id
  for (const revision of [...commits].reverse()) {
    if (revision.id !== id) continue
    if (revision.parents.length > 1) break
    id = revision.parents[0]
    for (const file of revision.files) {
      if (!file.complexity) {
        paths.delete(file.path)
        continue
      }
      const next = paths.get(file.path) ?? new Map<string, Change>()
      paths.set(
        file.path,
        compareFile(revision.id, file.path, file.complexity, next, later),
      )
    }
  }
  return later
}

/**
 * Link a previous complexity increase to a subsequent reduction without altering gate severity.
 * @param item - Ranked historical finding.
 * @param later - Index of directly observed reductions.
 * @param threshold - Keep increases visible if the subsequent result remains at or above this score.
 * @returns A finding with supporting evidence when a later decrease can be established.
 */
function withOutcome(
  item: ReviewItem,
  later: ReturnType<typeof followups>,
  threshold: number,
): ReviewItem {
  if (
    item.rule !== 'Complexity increase' ||
    !item.location?.symbol ||
    item.severity === 'high'
  )
    return item
  const change = later.get(
    JSON.stringify([item.id, item.location.path, item.location.symbol]),
  )
  if (!change) return item
  return {
    ...item,
    priority: change.after < threshold ? 'Context' : item.priority,
    later: change,
    reason:
      'The latest linked measurement fell to ' +
      String(change.after) +
      ' in ' +
      change.id.slice(0, 9) +
      (change.after < threshold
        ? '. Check the latest revision.'
        : '. This still meets the review threshold.'),
  }
}

/**
 * Rank historical observations separately from gates and from the initial structural inventory.
 * @param commits - Parent-first selection of revisions.
 * @param threshold - Function complexity level used by the reporting policy.
 * @param selected - Revisions to display while preserving evidence from the full history.
 * @returns Explained review order, measured improvements and inventory count.
 */
export function reviewHistory(
  commits: readonly Commit[],
  threshold = defaults.reporting.functionComplexity,
  selected: readonly Commit[] = commits,
) {
  const later = followups(commits)
  const order = new Map(selected.map((c, index) => [c.id, index]))
  const queue: ReviewItem[] = []
  let inventory = 0
  walk(commits, (c, prior) => {
    if (!order.has(c.id)) return
    inventory += c.baseline?.findings.length ?? 0
    for (const item of c.findings) {
      const key = identity(item)
      const previous = key ? prior.get(key) : undefined
      const [priority, reason] = classify(item, previous, threshold)
      queue.push(
        withOutcome(
          {
            ...item,
            id: c.id,
            priority,
            reason,
            occurrences: (previous?.count ?? 0) + 1,
            ...(previous ? { previous: previous.id } : {}),
          },
          later,
          threshold,
        ),
      )
    }
  })
  /**
   * Prefer larger complexity measurements when urgency and repeat counts tie.
   * @param item - Ranked review observation.
   * @returns Complexity after an increase, or zero for a different measurement.
   */
  const complexityScore = (item: ReviewItem) =>
    item.rule === 'Complexity increase'
      ? (item.later?.after ?? item.location?.after ?? 0)
      : 0
  queue.sort(
    (a, b) =>
      priorities.indexOf(a.priority) - priorities.indexOf(b.priority) ||
      b.occurrences - a.occurrences ||
      complexityScore(b) - complexityScore(a) ||
      Number(order.get(b.id)) - Number(order.get(a.id)),
  )
  return { queue, inventory, improved: reductions(selected, threshold) }
}
