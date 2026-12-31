/** @file Rebuild paired statistics from whitelisted observations at evaluation and import time. */
import type { TaskResult, TrialRecord } from './reporting.schema.js'
import { matchedRounds } from './matched-rounds.js'
type Reading = Omit<TrialRecord, 'acceptance'> & { acceptance: number }
type Amount = number | null | undefined

/**
 * Check that a measurement scope lists each path once.
 * @param paths - Measured paths.
 * @returns Whether the list has no duplicates.
 */
function unique(paths: readonly string[]) {
  return new Set(paths).size === paths.length
}
/**
 * Check that two scopes have the same size and members.
 * @param left - Baseline measurement scope.
 * @param right - Candidate measurement scope.
 * @returns Whether every candidate path is in an equally long baseline.
 */
function samePopulation(left: readonly string[], right: readonly string[]) {
  const paths = new Set(left)
  return left.length === right.length && right.every((path) => paths.has(path))
}
/**
 * Check for the same nonempty measurement population without duplicate paths.
 * @param left - Baseline measurement scope.
 * @param right - Candidate measurement scope.
 * @returns Whether function complexity can be compared.
 */
function matchingPaths(left: readonly string[], right: readonly string[]) {
  const usable = [left.length > 0, unique(left), unique(right)]
  return usable.every(Boolean) && samePopulation(left, right)
}
/**
 * Read the measured population of a trial.
 * @param reading - Trial observations.
 * @returns Measured paths, empty when none were recorded.
 */
function measured(reading: Reading) {
  return reading.measuredPaths ?? []
}
/**
 * Require matching measurement populations before comparing accepted attempts.
 * @param metric - Metric identifier.
 * @param a - Baseline observations.
 * @param b - Candidate observations.
 * @returns Whether both sides have compatible measurement provenance.
 */
function comparableScope(metric: string, a: Reading, b: Reading) {
  if (metric === 'complexity') return matchingPaths(measured(a), measured(b))
  return (
    !metric.toLowerCase().includes('token') ||
    [a.tokens, b.tokens].every((tokens) => tokens !== null)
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
 * Subtract the candidate from the baseline when both were measured.
 * @param a - Baseline amount.
 * @param b - Candidate amount.
 * @returns Saved amount, or null when either side is missing.
 */
function difference(a: Amount, b: Amount) {
  return a != null && b != null ? a - b : null
}
/**
 * Express a saving relative to a nonzero baseline.
 * @param saved - Saved amount, when comparable.
 * @param a - Baseline amount.
 * @returns Percentage saved, or null without a saving or denominator.
 */
function percentOf(saved: number | null, a: Amount) {
  return saved !== null && a ? (100 * saved) / a : null
}
/**
 * Compute paired savings only for successful runs with comparable measurements.
 * @param baseline - Control trial.
 * @param candidate - Trial with proposed guidance.
 * @returns Eligibility and per-metric savings with null for unavailable comparisons.
 */
export function compare(baseline: Reading, candidate: Reading) {
  const eligible = baseline.acceptance === 1 && candidate.acceptance === 1
  const reductions = measures.map((metric) => {
    const a = baseline[metric]
    const comparable = eligible && comparableScope(metric, baseline, candidate)
    const saved = comparable ? difference(a, candidate[metric]) : null
    return { metric, saved, percent: percentOf(saved, a) }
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

const claimed = [
  'pairs',
  'wins',
  'losses',
  'medianSaved',
  'medianPercent',
] as const
/**
 * Order one replay round as baseline then candidate and compare it.
 * @param first - Trial recorded first in the round.
 * @param second - Trial recorded second in the round.
 * @returns Paired savings for the round.
 */
function compareRound(first: TrialRecord, second: TrialRecord) {
  return first.variant === 'baseline'
    ? compare(first, second)
    : compare(second, first)
}
/**
 * Compare each adjacent pair of trials when every round is matched.
 * @param trials - Trials in recorded order.
 * @returns One comparison per complete round, none for unmatched rounds.
 */
function pairRounds(trials: readonly TrialRecord[]) {
  if (!matchedRounds(trials)) return []
  return trials.flatMap((first, index) => {
    const second = trials[index + 1]
    return index % 2 === 0 && second ? [compareRound(first, second)] : []
  })
}
/**
 * Derive all paired figures independently and flag contradictory or unverifiable claims.
 * @param task - Sanitized replay measurements and the publisher's claims.
 * @returns Reconstructed summaries and the names of rejected metrics.
 */
export function verifyPairs(task: TaskResult) {
  const summary = summarize(pairRounds(task.trials))
  const discrepancies = task.summary
    .filter((claim) => {
      const observed = summary.find((item) => item.metric === claim.metric)
      return !observed || claimed.some((k) => observed[k] !== claim[k])
    })
    .map((claim) => claim.metric)
  return { summary, discrepancies }
}
