/** @file Prioritize review evidence along first-parent histories and track measured simplifications. */

import { defaults, type Commit, type Finding } from '@commit-fit/domain'

export const priorities = ['High', 'Elevated', 'Review', 'Context'] as const
type Priority = (typeof priorities)[number]
type Occurrence = { id: string; count: number }
export type ReviewItem = Finding & {
  id: string
  priority: Priority
  reason: string
  previous?: string
  occurrences: number
}
type Reduction = {
  id: string
  fileDelta: number
  path: string
  symbol: string
  before: number
  after: number
  delta: number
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
  if (prior)
    return [
      'Elevated',
      'The same rule was observed here on an earlier revision.',
    ]
  if (
    rule === 'DIFF defect signal' ||
    rule === 'Defect signal' ||
    rule === 'Follow-up'
  )
    return [
      'Elevated',
      'Check the defect or follow-up evidence against the diff.',
    ]
  if (rule === 'Complexity increase' && (location?.after ?? 0) >= threshold)
    return [
      'Elevated',
      'Complexity increased to or above the configured threshold.',
    ]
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
  return (
    location && JSON.stringify([finding.rule, location.path, location.symbol])
  )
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
  const prior = new Map<string, Occurrence>()
  const stack: (Commit | (() => void))[] = [...roots]
  for (let current = stack.pop(); current; current = stack.pop()) {
    if (typeof current === 'function') {
      current()
      continue
    }
    visit(current, prior)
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
    stack.push(() => {
      for (const [key, previous] of restore) {
        if (previous) prior.set(key, previous)
        else prior.delete(key)
      }
    })
    for (const child of children.get(current.id) ?? []) stack.push(child)
  }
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
        if (fn.before >= threshold && fn.delta < 0 && fn.after > 0)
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

/**
 * Rank historical observations separately from gates and from the initial structural inventory.
 * @param commits - Parent-first selection of revisions.
 * @param threshold - Function complexity level used by the reporting policy.
 * @returns Explained review order, measured improvements and inventory count.
 */
export function reviewHistory(
  commits: readonly Commit[],
  threshold = defaults.reporting.functionComplexity,
) {
  const order = new Map(commits.map((c, index) => [c.id, index]))
  const queue: ReviewItem[] = []
  let inventory = 0
  walk(commits, (c, prior) => {
    inventory += c.baseline?.findings.length ?? 0
    for (const item of c.findings) {
      const key = identity(item)
      const previous = key ? prior.get(key) : undefined
      const [priority, reason] = classify(item, previous, threshold)
      queue.push({
        ...item,
        id: c.id,
        priority,
        reason,
        occurrences: (previous?.count ?? 0) + 1,
        ...(previous ? { previous: previous.id } : {}),
      })
    }
  })
  queue.sort(
    (a, b) =>
      priorities.indexOf(a.priority) - priorities.indexOf(b.priority) ||
      b.occurrences - a.occurrences ||
      Number(order.get(b.id)) - Number(order.get(a.id)),
  )
  return { queue, inventory, improved: reductions(commits, threshold) }
}
