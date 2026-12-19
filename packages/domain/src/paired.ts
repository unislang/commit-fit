/** @file Rebuild paired statistics from whitelisted observations at evaluation and import time. */
import type { Experiment } from './reporting.schema.js'
type Task = Experiment['results'][number]
type Trial = Task['trials'][number]
type Reading = Omit<Trial, 'acceptance'> & { acceptance: number }

/**
 * Check for the same nonempty measurement population without duplicate paths.
 * @param left - Baseline measurement scope.
 * @param right - Candidate measurement scope.
 * @returns Whether function complexity can be compared.
 */
function matchingPaths(
  left: readonly string[] = [],
  right: readonly string[] = [],
) {
  const paths = new Set(left)
  return (
    paths.size > 0 &&
    paths.size === left.length &&
    left.length === right.length &&
    new Set(right).size === right.length &&
    right.every((path) => paths.has(path))
  )
}
/**
 * Require matching measurement populations before comparing accepted attempts.
 * @param metric - Metric identifier.
 * @param a - Baseline observations.
 * @param b - Candidate observations.
 * @returns Whether both sides have compatible measurement provenance.
 */
function comparableScope(metric: string, a: Reading, b: Reading) {
  if (metric === 'complexity')
    return matchingPaths(a.measuredPaths, b.measuredPaths)
  return (
    !metric.toLowerCase().includes('token') ||
    (a.tokens !== null && b.tokens !== null)
  )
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
export function compare(baseline: Reading, candidate: Reading) {
  const eligible = baseline.acceptance === 1 && candidate.acceptance === 1
  const reductions = measures.map((metric) => {
    const a = baseline[metric],
      b = candidate[metric]
    const comparable = eligible && comparableScope(metric, baseline, candidate)
    const saved = comparable && a != null && b != null ? a - b : null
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
/**
 * Check ordered, adjacent rounds without trusting an imported summary or regrouping attempts.
 * @param trials - Trials as emitted by the alternating replay runner.
 * @returns Whether every round has exactly one observation of each variant.
 */
export function matchedRounds(trials: readonly { variant: string }[]) {
  return (
    trials.length % 2 === 0 &&
    trials.every(
      (trial, i) => i % 2 === 0 || trial.variant !== trials[i - 1]?.variant,
    )
  )
}

/**
 * Derive all paired figures independently and flag contradictory or unverifiable claims.
 * @param task - Sanitized replay measurements and the publisher's claims.
 * @returns Reconstructed summaries and the names of rejected metrics.
 */
export function verifyPairs(task: Task) {
  const pairs = []
  if (matchedRounds(task.trials))
    for (let i = 0; i < task.trials.length; i += 2) {
      const first = task.trials[i],
        second = task.trials[i + 1]
      if (first && second)
        pairs.push(
          first.variant === 'baseline'
            ? compare(first, second)
            : compare(second, first),
        )
    }
  const summary = summarize(pairs)
  const discrepancies = task.summary
    .filter((claim) => {
      const observed = summary.find((item) => item.metric === claim.metric)
      return (
        !observed ||
        (
          ['pairs', 'wins', 'losses', 'medianSaved', 'medianPercent'] as const
        ).some((k) => observed[k] !== claim[k])
      )
    })
    .map((claim) => claim.metric)
  return { summary, discrepancies }
}
