/** @file Compare a selected revision with its own first-parent history and separate artifact churn. */

import {
  outcomePolicySchema,
  type Commit,
  type Reporting,
  type ChangedFile,
  type OutcomePolicy,
} from '@commit-fit/domain'
import { historical, type Metric } from './outcome-metrics.js'

/**
 * Count parent additions removed by the child using two sorted sets of hunk intervals.
 * @param old - File in the parent change.
 * @param next - File in the child change.
 * @returns Overlapping lines, or null if either side lacks complete hunk coverage.
 */
export function replaced(old: ChangedFile, next: ChangedFile) {
  const added = old.ranges.filter((r) => r.added)
  const deleted = next.ranges.filter((r) => r.deleted)
  if (
    added.reduce((n, r) => n + r.added, 0) !== old.added ||
    deleted.reduce((n, r) => n + r.deleted, 0) !== next.deleted
  )
    return null
  let total = 0
  let j = 0
  for (const a of added) {
    const end = a.newStart + a.added
    for (; j < deleted.length; j++) {
      const d = deleted[j]
      if (!d || d.oldStart >= end) break
      const stop = d.oldStart + d.deleted
      total += Math.max(
        0,
        Math.min(stop, end) - Math.max(d.oldStart, a.newStart),
      )
      if (stop > end) break
    }
  }
  return total
}

/**
 * Measure share of lines added by the parent and removed one revision later.
 * @param prior - Eligible text files changed in the direct single-parent predecessor.
 * @param files - Current non-artifact text changes.
 * @returns Percentage or null without complete evidence.
 */
function quickEdits(prior: ChangedFile[], files: ChangedFile[]) {
  const changed = new Map(files.map((f) => [f.path, f]))
  let added = 0,
    deleted = 0
  for (const file of prior) {
    added += file.added
    const next = changed.get(file.path)
    if (!next?.deleted || !file.added) continue
    const count = replaced(file, next)
    if (count === null) return null
    deleted += count
  }
  return rate(deleted, added)
}

/**
 * Keep missing data separate from zero and normalize by the actual exposure.
 * @param n - Numerator.
 * @param total - Eligible population.
 * @returns Rate per hundred or null for no exposure.
 */
const rate = (n: number, total: number) => (total ? (100 * n) / total : null)

/**
 * Summarize measured complexity, including reductions hidden by growth elsewhere.
 * @param files - Non-artifact text changes.
 * @param threshold - Inclusive complexity review threshold.
 * @returns Normalized rates for measured lines and surviving functions.
 */
function complexityRates(files: ChangedFile[], threshold: number) {
  let measured = 0,
    growth = 0,
    crossings = 0,
    offset = 0,
    reductions = 0
  for (const file of files) {
    const score = file.complexity
    if (!score) continue
    measured += file.added + file.deleted
    growth += Math.max(0, score.delta)
    const reduced = score.functions.filter(
      (fn) => fn.before >= threshold && fn.after > 0 && fn.delta < 0,
    ).length
    reductions += reduced
    if (score.delta >= 0) offset += reduced
    crossings += score.functions.filter(
      (fn) => fn.after >= threshold && fn.before < threshold,
    ).length
  }
  return {
    growth: rate(growth, measured),
    crossings: rate(crossings, measured),
    offset: rate(offset, reductions),
  }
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
  const prior =
    parent?.parents.length === 1 ? parent.files.filter(eligible) : []
  const paths = new Set(prior.map((f) => f.path))
  const flagged = new Set(c.findings.map((item) => item.location?.path))
  const volume = c.added + c.deleted
  const generated = c.files.reduce(
    (n, f) => n + (artifacts.has(f.path) ? f.added + f.deleted : 0),
    0,
  )
  return {
    id: c.id,
    volume,
    generated,
    rates: {
      edits: files.length ? quickEdits(prior, files) : null,
      repeat: paths.size
        ? rate(files.filter((f) => paths.has(f.path)).length, files.length)
        : null,
      flagged: rate(
        files.filter((f) => flagged.has(f.path)).length,
        files.length,
      ),
      ...complexityRates(files, threshold),
      generated: artifacts.size ? rate(generated, volume) : null,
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
  const samples = []
  let cursor = selected.findLast((c) => c.parents.length === 1)
  const seen = new Set<string>()
  while (cursor && samples.length <= settings.window && !seen.has(cursor.id)) {
    seen.add(cursor.id)
    const parent = lookup.get(String(cursor.parents[0]))
    if (cursor.parents.length === 1 && ids.has(cursor.id))
      samples.push(measure(cursor, parent, artifacts, threshold))
    cursor = parent
  }
  return samples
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
  const settings = policy.outcomes ?? outcomePolicySchema.parse({})
  const samples = ancestry(
    selected,
    lookup,
    settings,
    policy.functionComplexity,
  )
  const rows = []
  for (const key of [
    'edits',
    'repeat',
    'flagged',
    'growth',
    'crossings',
    'offset',
    'generated',
  ] as const) {
    if (key === 'generated' && !settings.artifactPaths.length) continue
    rows.push(
      historical(
        metrics[key],
        samples.map((s) => s.rates[key]),
        settings.minimumHistory,
      ),
    )
  }
  return { settings, samples, rows }
}
/** Change outcome settings, samples and assessed rows for a selection. */
export type ChangeOutcomes = ReturnType<typeof changeOutcomes>
