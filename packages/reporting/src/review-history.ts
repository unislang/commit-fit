/** @file Prioritize review evidence along first-parent histories and track measured simplifications. */

import {
  defaults,
  findPattern,
  type ChangedFile,
  type Commit,
  type Finding,
  type FunctionComplexity,
} from '@commit-fit/domain'
import { followups, named, type Followups } from './review-history-followups.js'

export { named }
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
type Verdict = [Priority, string]
type Evidence = {
  finding: Finding
  prior: Occurrence | undefined
  threshold: number
}
type Policy = { later: Followups; threshold: number }

const defects = new Set(['DIFF defect signal', 'Defect signal', 'Follow-up'])
const increase = 'Complexity increase'

/**
 * Read the complexity a finding measured after the change.
 * @param finding - Evidence with an optional measured location.
 * @returns Resulting score, or zero without a measurement.
 */
function measured(finding: Finding) {
  return finding.location?.after ?? 0
}

/**
 * Explain whether evidence warrants attention ahead of routine review.
 * @param evidence - Production finding, its previous occurrence and the complexity threshold.
 * @returns Reason for elevating the item, when applicable.
 */
function elevatedReason(evidence: Evidence) {
  const { finding, prior, threshold } = evidence
  const reasons: [boolean, string][] = [
    [Boolean(prior), 'The same rule was observed here on an earlier revision.'],
    [
      defects.has(finding.rule),
      'Check the defect or follow-up evidence against the diff.',
    ],
    [
      finding.rule === increase && measured(finding) >= threshold,
      'Complexity increased to or above the configured threshold.',
    ],
  ]
  return reasons.find(([applies]) => applies)?.[1]
}

/**
 * Put high-severity evidence first.
 * @param evidence - Finding under review.
 * @returns Verdict for high severity, otherwise nothing.
 */
function severe(evidence: Evidence): Verdict | undefined {
  return evidence.finding.severity === 'high'
    ? ['High', 'High-severity evidence. Verify the impact first.']
    : undefined
}

/**
 * Treat evidence located in tests as context.
 * @param evidence - Finding under review.
 * @returns Verdict for test locations, otherwise nothing.
 */
function testContext(evidence: Evidence): Verdict | undefined {
  return evidence.finding.location?.test
    ? ['Context', 'Review the test setup and its effect on coverage.']
    : undefined
}

/**
 * Use the review guidance of a registered structural pattern.
 * @param evidence - Finding under review.
 * @returns Verdict carrying the pattern's guidance, otherwise nothing.
 */
function guided(evidence: Evidence): Verdict | undefined {
  const guidance = findPattern(evidence.finding.rule)?.review
  return guidance ? ['Review', guidance] : undefined
}

/**
 * Elevate repeated, defect-linked or threshold-crossing evidence.
 * @param evidence - Finding under review with its history and threshold.
 * @returns Elevated verdict with its reason, otherwise nothing.
 */
function elevated(evidence: Evidence): Verdict | undefined {
  const reason = elevatedReason(evidence)
  return reason ? ['Elevated', reason] : undefined
}

/**
 * Ask for source verification when only a text match supports the finding.
 * @param evidence - Finding under review.
 * @returns Verdict for pattern-based locations, otherwise nothing.
 */
function textMatch(evidence: Evidence): Verdict | undefined {
  return evidence.finding.location?.basis === 'pattern'
    ? ['Review', 'Only a text match was available. Verify the source.']
    : undefined
}

const verdicts = [severe, testContext, guided, elevated, textMatch]

/**
 * Explain the most important reason for reviewing an observation.
 * @param evidence - Measurement or review evidence, its nearest earlier occurrence and the threshold.
 * @returns Ordered priority and its human-readable rationale.
 */
function classify(evidence: Evidence): Verdict {
  for (const judge of verdicts) {
    const verdict = judge(evidence)
    if (verdict) return verdict
  }
  return ['Review', 'Inspect the change and its test coverage.']
}

/**
 * Detect a parser label that cannot identify the same function across revisions.
 * @param symbol - Lexically qualified label, absent for file-level evidence.
 * @returns Whether a label exists but is ordinal or anonymous.
 */
function unnamed(symbol: string | undefined) {
  return symbol !== undefined && !named(symbol)
}

/**
 * Identify a repeat conservatively by rule, path and optional function.
 * @param finding - Source-linked finding or unlocated commit observation.
 * @returns Stable evidence identity, absent for commit-wide findings.
 */
function identity(finding: Finding) {
  const { location } = finding
  if (!location || unnamed(location.symbol)) return undefined
  return JSON.stringify([finding.rule, location.path, location.symbol])
}

/**
 * Find the list a revision belongs to: its first parent's children or the roots.
 * @param c - Revision to place.
 * @param children - Children recorded for each revision seen so far.
 * @param roots - Revisions without a scanned first parent.
 * @returns The list to append the revision to.
 */
function siblingsOf(
  c: Commit,
  children: Map<string, Commit[]>,
  roots: Commit[],
) {
  const parent = c.parents[0]
  return (parent && children.get(parent)) || roots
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
    siblingsOf(c, children, roots).push(c)
    children.set(c.id, [])
  }
  return { children, roots }
}

/**
 * Count how often evidence was seen before the current revision.
 * @param prior - Previous occurrence, when one exists.
 * @returns Earlier observations on this chain.
 */
function seen(prior: Occurrence | undefined) {
  return prior?.count ?? 0
}

/**
 * Collect the distinct evidence identities of a revision, including its baseline inventory.
 * @param current - Revision whose findings are recorded.
 * @returns Identities in first-seen order.
 */
function identities(current: Commit) {
  const findings = [...(current.baseline?.findings ?? []), ...current.findings]
  return new Set(findings.flatMap((item) => identity(item) ?? []))
}

/**
 * Apply one revision's distinct evidence and retain the prior values needed at a fork.
 * @param current - Revision to record after visiting its findings.
 * @param prior - Active lookup for the current traversal path.
 * @returns An undo operation to run before visiting any siblings.
 */
function recordRevision(current: Commit, prior: Map<string, Occurrence>) {
  const restore = new Map<string, Occurrence | undefined>()
  for (const key of identities(current)) {
    const prev = prior.get(key)
    restore.set(key, prev)
    prior.set(key, { id: current.id, count: seen(prev) + 1 })
  }
  return () => {
    for (const [key, previous] of restore) {
      if (previous) prior.set(key, previous)
      else prior.delete(key)
    }
  }
}

type Visit = (c: Commit, prior: ReadonlyMap<string, Occurrence>) => void
type Walk = {
  children: Map<string, Commit[]>
  prior: Map<string, Occurrence>
  stack: (Commit | (() => void))[]
  visit: Visit
}

/**
 * Visit one revision, record its evidence and schedule its children ahead of any siblings.
 * @param current - Revision reached on the active first-parent chain.
 * @param state - Traversal stack, forest and evidence seen so far.
 */
function advance(current: Commit, state: Walk) {
  const { children, prior, stack } = state
  state.visit(current, prior)
  const undo = recordRevision(current, prior)
  if (stack.length) stack.push(undo)
  children.get(current.id)?.forEach((child) => stack.push(child))
}

/**
 * Walk parent-first revisions without sharing evidence between sibling branches.
 * @param commits - Selected changes in Git topological order, parents first.
 * @param visit - Callback seeing only earlier observations on this first-parent chain.
 */
function walk(commits: readonly Commit[], visit: Visit) {
  const { children, roots } = firstParents(commits)
  const state: Walk = { children, prior: new Map(), stack: [...roots], visit }
  const { stack } = state
  for (let current = stack.pop(); current; current = stack.pop()) {
    if (typeof current === 'function') current()
    else advance(current, state)
  }
}

/**
 * Recognize a named function that survived the change with a lower score.
 * @param fn - Function scores before and after the change.
 * @returns Whether the function still exists and became simpler.
 */
function simplified(fn: FunctionComplexity) {
  return fn.delta < 0 && fn.after > 0 && named(fn.name)
}

/**
 * List the highlighted reductions measured in one changed file.
 * @param id - Revision that changed the file.
 * @param file - Changed file with optional complexity measurements.
 * @param threshold - Minimum prior complexity for a reduction to be highlighted.
 * @returns Reductions in surviving named functions.
 */
function fileReductions(
  id: string,
  file: ChangedFile,
  threshold: number,
): Reduction[] {
  const { complexity, path } = file
  if (!complexity) return []
  return complexity.functions
    .filter((fn) => fn.before >= threshold && simplified(fn))
    .map((fn) => ({
      id,
      fileDelta: complexity.delta,
      path,
      symbol: fn.name,
      before: fn.before,
      after: fn.after,
      delta: fn.delta,
    }))
}

/**
 * Identify reductions in surviving functions, avoiding credit for removals or renames.
 * @param commits - Analyzed revisions.
 * @param threshold - Minimum prior complexity for a reduction to be highlighted.
 * @returns Largest measured reductions first.
 */
function reductions(commits: readonly Commit[], threshold: number) {
  return commits
    .filter((c) => c.parents.length === 1)
    .flatMap((c) =>
      c.files.flatMap((file) => fileReductions(c.id, file, threshold)),
    )
    .sort((a, b) => a.delta - b.delta)
}

/**
 * Limit later outcomes to complexity increases that are not already a high-severity gate.
 * @param item - Ranked historical finding.
 * @returns Whether a later measurement may change how the item is presented.
 */
function linkable(item: ReviewItem) {
  return item.rule === increase && item.severity !== 'high'
}

/**
 * Build the lookup key of a finding's function in the index of later measurements.
 * @param item - Ranked historical finding.
 * @returns Key by revision, path and name, absent without a function.
 */
function followupKey(item: ReviewItem) {
  const { id, location } = item
  return location?.symbol
    ? JSON.stringify([id, location.path, location.symbol])
    : undefined
}

/**
 * Find the later measurement of a complexity increase that is not already a high-severity gate.
 * @param item - Ranked historical finding.
 * @param later - Index of directly observed reductions.
 * @returns The connected later result, when one can be established.
 */
function linkedChange(item: ReviewItem, later: Followups) {
  const key = linkable(item) ? followupKey(item) : undefined
  return key === undefined ? undefined : later.get(key)
}

/**
 * Link a previous complexity increase to a subsequent reduction without altering gate severity.
 * @param item - Ranked historical finding.
 * @param policy - Index of directly observed reductions and the score that keeps increases visible.
 * @returns A finding with supporting evidence when a later decrease can be established.
 */
function withOutcome(item: ReviewItem, policy: Policy): ReviewItem {
  const change = linkedChange(item, policy.later)
  if (!change) return item
  const [priority, advice]: Verdict =
    change.after < policy.threshold
      ? ['Context', '. Check the latest revision.']
      : [item.priority, '. This still meets the review threshold.']
  return {
    ...item,
    priority,
    later: change,
    reason:
      'The latest linked measurement fell to ' +
      String(change.after) +
      ' in ' +
      change.id.slice(0, 9) +
      advice,
  }
}

/**
 * Find the nearest earlier observation of the same evidence on this first-parent chain.
 * @param item - Finding being ranked.
 * @param prior - Evidence recorded on earlier revisions of the chain.
 * @returns Previous occurrence, absent for new or commit-wide findings.
 */
function earlier(item: Finding, prior: ReadonlyMap<string, Occurrence>) {
  const key = identity(item)
  return key === undefined ? undefined : prior.get(key)
}

/**
 * Rank one finding of a revision and attach its history.
 * @param id - Revision the finding belongs to.
 * @param item - Finding being ranked.
 * @param previous - Nearest earlier occurrence of the same evidence.
 * @param policy - Later measurements and the configured complexity threshold.
 * @returns Explained review item.
 */
function review(
  id: string,
  item: Finding,
  previous: Occurrence | undefined,
  policy: Policy,
) {
  const { threshold } = policy
  const [priority, reason] = classify({
    finding: item,
    prior: previous,
    threshold,
  })
  const ranked: ReviewItem = {
    ...item,
    id,
    priority,
    reason,
    occurrences: seen(previous) + 1,
    ...(previous ? { previous: previous.id } : {}),
  }
  return withOutcome(ranked, policy)
}

/**
 * Prefer larger complexity measurements when urgency and repeat counts tie.
 * @param item - Ranked review observation.
 * @returns Complexity after an increase, or zero for a different measurement.
 */
function complexityScore(item: ReviewItem) {
  if (item.rule !== increase) return 0
  return item.later ? item.later.after : measured(item)
}

/**
 * Order review items by priority, then by how often the evidence repeated.
 * @param a - First ranked item.
 * @param b - Second ranked item.
 * @returns Negative when the first item is more urgent, zero on a tie.
 */
function urgency(a: ReviewItem, b: ReviewItem) {
  return (
    priorities.indexOf(a.priority) - priorities.indexOf(b.priority) ||
    b.occurrences - a.occurrences
  )
}

/**
 * Count the initial structural inventory recorded with a revision.
 * @param c - Revision with an optional baseline.
 * @returns Number of baseline findings.
 */
function inventoryOf(c: Commit) {
  return c.baseline?.findings.length ?? 0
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
  const policy: Policy = { later: followups(commits), threshold }
  const order = new Map(selected.map((c, index) => [c.id, index]))
  const queue: ReviewItem[] = []
  let inventory = 0
  walk(commits, (c, prior) => {
    if (!order.has(c.id)) return
    inventory += inventoryOf(c)
    for (const item of c.findings)
      queue.push(review(c.id, item, earlier(item, prior), policy))
  })
  queue.sort(
    (a, b) =>
      urgency(a, b) ||
      complexityScore(b) - complexityScore(a) ||
      Number(order.get(b.id)) - Number(order.get(a.id)),
  )
  return { queue, inventory, improved: reductions(selected, threshold) }
}
