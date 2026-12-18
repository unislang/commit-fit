/** @file Compare the cost and complexity of accepted task implementations. */

import { measureComplexity, analyze } from '@commit-fit/analysis'
import type { Settings } from '@commit-fit/domain'
import type { Task } from './manifest.js'
import type { Trial } from './mastra/workflows/pr-replay/trial.schema.js'

/**
 * Measure only editable files using the same analysis policy as scans.
 * @param task - Replay task.
 * @param initial - Original file snapshot.
 * @param current - Trial result.
 * @param settings - Analysis settings.
 * @returns Complexity totals, change and measured paths.
 * @throws If the complexity configuration or measurement fails.
 */
export function evaluateComplexity(
  task: Task,
  initial: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
  settings: Settings,
) {
  const patch = analyze(
    {
      id: task.id,
      parents: [],
      name: '',
      email: '',
      date: '',
      message: '',
      subject: '',
      diff: '',
      files: task.files.map((path) => ({
        path,
        binary: false,
        added: 0,
        deleted: 0,
      })),
    },
    null,
    settings.analysis,
  )
  const measured = measureComplexity(
    patch,
    (paths) =>
      new Map(
        paths.map((path) => [
          path,
          { before: initial.get(path) ?? '', after: current.get(path) ?? '' },
        ]),
      ),
    settings.analysis.complexity,
  )
  const cc = measured.complexity
  return {
    complexity: cc?.after ?? null,
    complexityDelta: cc?.delta ?? null,
    measuredFiles: cc?.measured ?? 0,
    measuredPaths: measured.files
      .filter((f) => f.complexity)
      .map((f) => f.path),
  }
}
const measures = [
  'tokens',
  'inputTokens',
  'outputTokens',
  'modelCalls',
  'toolCalls',
  'elapsedMs',
  'complexity',
] as const
/**
 * Compute paired savings only for successful runs with comparable measurements.
 * @param baseline - Control trial.
 * @param candidate - Trial with proposed guidance.
 * @returns Eligibility and per-metric savings with null for unavailable comparisons.
 */
export function compare(baseline: Trial, candidate: Trial) {
  const eligible = baseline.acceptance === 1 && candidate.acceptance === 1
  const reductions = measures.map((metric) => {
    const a = baseline[metric],
      b = candidate[metric]
    const comparable =
      eligible &&
      a !== null &&
      b !== null &&
      (metric !== 'complexity' ||
        JSON.stringify(baseline.measuredPaths) ===
          JSON.stringify(candidate.measuredPaths)) &&
      (!metric.toLowerCase().includes('token') ||
        (baseline.tokens !== null && candidate.tokens !== null))
    const saved = comparable ? a - b : null
    return {
      metric,
      saved,
      percent: saved !== null && a ? (100 * saved) / a : null,
    }
  })
  return { eligible, reductions }
}
// Paired medians avoid weighting the longest trial more heavily than other rounds.
/**
 * Compute the middle value without reordering the supplied observations.
 * @param values - Numeric observations.
 * @returns Median or null for an empty sample.
 */
function median(values: readonly number[]) {
  const ordered = values.toSorted((a, b) => a - b)
  const middle = Math.floor(ordered.length / 2)
  const high = ordered[middle]
  if (high === undefined) return null
  return ordered.length % 2 ? high : (Number(ordered[middle - 1]) + high) / 2
}
/**
 * Aggregate paired outcomes without weighting by trial duration.
 * @param pairs - Comparable and excluded trial pairs.
 * @returns Per-metric sample counts, wins, losses and medians.
 */
export function summarize(pairs: readonly ReturnType<typeof compare>[]) {
  return measures.map((metric) => {
    const reductions = pairs.flatMap((p) =>
      p.reductions.filter((r) => r.metric === metric),
    )
    const saved = reductions.flatMap((r) => (r.saved === null ? [] : [r.saved]))
    return {
      metric,
      pairs: saved.length,
      wins: saved.filter((n) => n > 0).length,
      losses: saved.filter((n) => n < 0).length,
      medianSaved: median(saved),
      medianPercent: median(
        reductions.flatMap((r) => (r.percent === null ? [] : [r.percent])),
      ),
    }
  })
}
