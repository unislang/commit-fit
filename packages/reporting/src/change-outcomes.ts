/** @file Compare a selected revision with its own first-parent history and separate artifact churn. */

import {
  outcomePolicySchema,
  type Commit,
  type Reporting,
  type ChangedFile,
  type ChangedRange,
  type OutcomePolicy,
} from '@commit-fit/domain'
import { historical, type Metric } from './outcome-metrics.js'

/** Running position in the sorted deletions and the overlap counted so far. */
type Sweep = { index: number; total: number }

/**
 * Sum one numeric field across a list.
 * @param items - Records carrying the field.
 * @param pick - Reader for the field to add.
 * @returns Total of the selected values.
 */
function sum<T>(items: readonly T[], pick: (item: T) => number) {
  return items.reduce((n, item) => n + pick(item), 0)
}

/**
 * Check that a deletion exists and begins before an addition ends.
 * @param d - Next deletion in the sweep, if any.
 * @param end - Exclusive end of the current addition.
 * @returns Whether the deletion can still overlap the addition.
 */
const reaches = (d: ChangedRange | undefined, end: number): d is ChangedRange =>
  d !== undefined && d.oldStart < end

/**
 * Add the lines of one addition removed by the deletions at the sweep position.
 * @param a - Addition in the parent change.
 * @param deleted - Sorted deletions in the child change.
 * @param sweep - Shared position and total, advanced past exhausted deletions.
 */
function overlap(a: ChangedRange, deleted: ChangedRange[], sweep: Sweep) {
  const end = a.newStart + a.added
  for (
    let d = deleted[sweep.index];
    reaches(d, end);
    d = deleted[++sweep.index]
  ) {
    const stop = d.oldStart + d.deleted
    sweep.total += Math.max(
      0,
      Math.min(stop, end) - Math.max(d.oldStart, a.newStart),
    )
    if (stop > end) break
  }
}

/**
 * Count parent additions removed by the child using two sorted sets of hunk intervals.
 * @param old - File in the parent change.
 * @param next - File in the child change.
 * @returns Overlapping lines, or null if either side lacks complete hunk coverage.
 */
export function replaced(old: ChangedFile, next: ChangedFile) {
  const added = old.ranges.filter((r) => r.added)
  const deleted = next.ranges.filter((r) => r.deleted)
  const partial =
    sum(added, (r) => r.added) !== old.added ||
    sum(deleted, (r) => r.deleted) !== next.deleted
  if (partial) return null
  const sweep = { index: 0, total: 0 }
  added.forEach((a) => {
    overlap(a, deleted, sweep)
  })
  return sweep.total
}

/**
 * Add counts while keeping an unknown count unknown.
 * @param counts - Measured counts, null where evidence is incomplete.
 * @returns Total, or null when any count is missing.
 */
function known(counts: (number | null)[]) {
  return counts.reduce<number | null>(
    (n, count) => (n === null || count === null ? null : n + count),
    0,
  )
}

/**
 * Measure share of lines added by the parent and removed one revision later.
 * @param prior - Eligible text files changed in the direct single-parent predecessor.
 * @param files - Current non-artifact text changes.
 * @returns Percentage or null without complete evidence.
 */
function quickEdits(prior: ChangedFile[], files: ChangedFile[]) {
  const changed = new Map(
    files.filter((f) => f.deleted).map((f) => [f.path, f]),
  )
  const deleted = known(
    prior
      .filter((file) => file.added)
      .map((file) => {
        const next = changed.get(file.path)
        return next ? replaced(file, next) : 0
      }),
  )
  if (deleted === null) return null
  return rate(
    deleted,
    sum(prior, (f) => f.added),
  )
}

/**
 * Keep missing data separate from zero and normalize by the actual exposure.
 * @param n - Numerator.
 * @param total - Eligible population.
 * @returns Rate per hundred or null for no exposure.
 */
const rate = (n: number, total: number) => (total ? (100 * n) / total : null)

/**
 * Withhold a measurement whose population is empty.
 * @param population - Size of the population the measurement needs.
 * @param value - Deferred measurement.
 * @returns The measurement, or null without a population.
 */
const when = (population: number, value: () => number | null) =>
  population ? value() : null

/**
 * Tally the complexity movement of one file.
 * @param file - Non-artifact text change.
 * @param threshold - Inclusive complexity review threshold.
 * @returns Measured lines, growth, crossings and reductions, all zero when unmeasured.
 */
function complexityTally(file: ChangedFile, threshold: number) {
  const score = file.complexity
  if (!score)
    return { measured: 0, growth: 0, crossings: 0, offset: 0, reductions: 0 }
  const reductions = score.functions.filter(
    (fn) => fn.before >= threshold && fn.after > 0 && fn.delta < 0,
  ).length
  return {
    measured: file.added + file.deleted,
    growth: Math.max(0, score.delta),
    crossings: score.functions.filter(
      (fn) => fn.after >= threshold && fn.before < threshold,
    ).length,
    offset: score.delta >= 0 ? reductions : 0,
    reductions,
  }
}

/**
 * Summarize measured complexity, including reductions hidden by growth elsewhere.
 * @param files - Non-artifact text changes.
 * @param threshold - Inclusive complexity review threshold.
 * @returns Normalized rates for measured lines and surviving functions.
 */
function complexityRates(files: ChangedFile[], threshold: number) {
  const tallies = files.map((file) => complexityTally(file, threshold))
  const measured = sum(tallies, (t) => t.measured)
  return {
    growth: rate(
      sum(tallies, (t) => t.growth),
      measured,
    ),
    crossings: rate(
      sum(tallies, (t) => t.crossings),
      measured,
    ),
    offset: rate(
      sum(tallies, (t) => t.offset),
      sum(tallies, (t) => t.reductions),
    ),
  }
}

/**
 * Select the parent's eligible files when it is an ordinary single-parent change.
 * @param parent - Direct parent if scanned.
 * @param eligible - Predicate for authored text paths.
 * @returns Comparable parent files, empty for roots, merges and gaps.
 */
function priorFiles(
  parent: Commit | undefined,
  eligible: (f: ChangedFile) => boolean,
) {
  return parent?.parents.length === 1 ? parent.files.filter(eligible) : []
}

/**
 * Derive measurements for a single commit using only its immediate context.
 * @param c - Measured revision.
 * @param parent - Direct parent if scanned.
 * @param artifacts - Configured generated paths.
 * @param threshold - Inclusive decision complexity review threshold.
 * @returns Revision identifier, churn decomposition and comparison measures.
 */
function measure(
  c: Commit,
  parent: Commit | undefined,
  artifacts: Set<string>,
  threshold: number,
) {
  /**
   * Accept only authored text paths on both sides of a comparison.
   * @param f - A changed path.
   * @returns Whether the path belongs to the comparison population.
   */
  const eligible = (f: ChangedFile) => !f.binary && !artifacts.has(f.path)
  const files = c.files.filter(eligible)
  const prior = priorFiles(parent, eligible)
  const paths = new Set(prior.map((f) => f.path))
  const flagged = new Set(c.findings.map((item) => item.location?.path))
  const volume = c.added + c.deleted
  const generated = sum(
    c.files.filter((f) => artifacts.has(f.path)),
    (f) => f.added + f.deleted,
  )
  /**
   * Express a subset of the eligible files as a share of all of them.
   * @param chosen - Paths that qualify.
   * @returns Percentage of eligible files, or null without any.
   */
  const share = (chosen: ReadonlySet<string | undefined>) =>
    rate(files.filter((f) => chosen.has(f.path)).length, files.length)
  return {
    id: c.id,
    volume,
    generated,
    rates: {
      edits: when(files.length, () => quickEdits(prior, files)),
      repeat: when(paths.size, () => share(paths)),
      flagged: share(flagged),
      ...complexityRates(files, threshold),
      generated: when(artifacts.size, () => rate(generated, volume)),
    },
  }
}
/** Comparison measures derived from each change and its direct parent. */
type ChangeRate =
  | 'edits'
  | 'repeat'
  | 'flagged'
  | 'growth'
  | 'crossings'
  | 'offset'
  | 'generated'
const metrics: Record<ChangeRate, Metric> = {
  edits: {
    name: 'Immediate re-edits',
    unit: '%',
    action:
      'Parent additions removed in this change, divided by parent additions. Inspect moves, formatting and planned iteration before treating them as rework.',
  },
  repeat: {
    name: 'Files edited twice in a row',
    unit: '%',
    action:
      'Share of changed text paths also in the direct parent. Check for small follow-ups or a planned sequence.',
  },
  flagged: {
    name: 'Files with findings',
    unit: '%',
    action:
      'Share of changed text paths with a located alert. Check the evidence on each path. Whole-commit alerts are excluded.',
  },
  growth: {
    name: 'Complexity growth',
    unit: 'CC / 100 lines',
    action:
      'Sum of positive file deltas per 100 measured lines changed. Review extracted helpers and new features separately.',
  },
  crossings: {
    name: 'Functions crossing the complexity limit',
    unit: 'per 100 lines',
    action:
      'Functions newly reaching the configured threshold per 100 measured lines changed. Check unstable callback names.',
  },
  offset: {
    name: 'Simpler functions, no file reduction',
    unit: '%',
    action:
      'Check whether simplifying a function moved decisions into helpers. This share counts reductions where total file complexity stayed flat or rose.',
  },
  generated: {
    name: 'Generated lines',
    unit: '%',
    action: 'Review source edits separately from regenerated files.',
  },
}

/**
 * Follow first parents from a starting revision until history ends or repeats.
 * @param start - Newest revision to visit, if any.
 * @param lookup - Complete repository index.
 * @yields Each revision on the chain, newest first.
 */
function* firstParents(
  start: Commit | undefined,
  lookup: ReadonlyMap<string, Commit>,
) {
  const seen = new Set<string>()
  for (
    let cursor = start;
    cursor && !seen.has(cursor.id);
    cursor = lookup.get(String(cursor.parents[0]))
  ) {
    seen.add(cursor.id)
    yield cursor
  }
}

/**
 * Collect a bounded set of observations on the selected first-parent chain.
 * @param selected - Current history filter in repository order.
 * @param lookup - Complete repository index.
 * @param settings - Window and exact generated paths.
 * @param threshold - Inclusive complexity limit.
 * @returns Measurements in newest-first order.
 */
function ancestry(
  selected: Commit[],
  lookup: ReadonlyMap<string, Commit>,
  settings: OutcomePolicy,
  threshold: number,
) {
  const artifacts = new Set(settings.artifactPaths)
  const ids = new Set(selected.map((c) => c.id))
  const tip = selected.findLast((c) => c.parents.length === 1)
  /**
   * Measure a revision when it is a selected single-parent change.
   * @param cursor - Revision on the first-parent chain.
   * @returns One measurement, or none for roots, merges and unselected revisions.
   */
  const sample = (cursor: Commit) =>
    cursor.parents.length === 1 && ids.has(cursor.id)
      ? [
          measure(
            cursor,
            lookup.get(String(cursor.parents[0])),
            artifacts,
            threshold,
          ),
        ]
      : []
  const samples = []
  for (const cursor of firstParents(tip, lookup)) {
    if (samples.length > settings.window) break
    samples.push(...sample(cursor))
  }
  return samples
}

/** Outcome rows in display order. */
const order = [
  'edits',
  'repeat',
  'flagged',
  'growth',
  'crossings',
  'offset',
  'generated',
] as const

/**
 * Read the outcome policy, falling back to schema defaults.
 * @param policy - Comparison thresholds and artifact paths.
 * @returns Configured or default outcome settings.
 */
function outcomeSettings(policy: Reporting) {
  return policy.outcomes ?? outcomePolicySchema.parse({})
}

/**
 * Walk the selected tip's ancestry, excluding roots, merges and unrelated branches.
 * @param history - Full parent-first report for resolving real parent links.
 * @param selected - Filtered commits in report order.
 * @param policy - Comparison thresholds and artifact paths.
 * @param lookup - Optional stable parent index shared by subsequent selections.
 * @returns Bounded evidence and outcome rows for the newest selected single-parent revision.
 */
export function changeOutcomes(
  history: Commit[],
  selected: Commit[],
  policy: Reporting,
  lookup: ReadonlyMap<string, Commit> = new Map(history.map((c) => [c.id, c])),
) {
  const settings = outcomeSettings(policy)
  const samples = ancestry(
    selected,
    lookup,
    settings,
    policy.functionComplexity,
  )
  const rows = order
    .filter((key) => key !== 'generated' || settings.artifactPaths.length > 0)
    .map((key) =>
      historical(
        metrics[key],
        samples.map((s) => s.rates[key]),
        settings.minimumHistory,
      ),
    )
  return { settings, samples, rows }
}
/** Change outcome settings, samples and assessed rows for a selection. */
export type ChangeOutcomes = ReturnType<typeof changeOutcomes>
