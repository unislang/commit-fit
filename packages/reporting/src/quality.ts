/** @file Aggregate chronological quality observations into calendar periods and moving averages. */

import type { Commit } from '@commit-fit/domain'

export type QualityMeasure =
  | 'Cyclomatic complexity'
  | 'DIFF defect signals'
  | 'Review findings'
  | 'Corrective changes'
export const qualityMeasures = [
  'Cyclomatic complexity',
  'DIFF defect signals',
  'Review findings',
  'Corrective changes',
] as const satisfies readonly QualityMeasure[]
/** One UTC interval with contributing commits and the eligible denominator for the chosen metric. */
export interface Period {
  date: string
  rows: Commit[]
  eligible: number
  selected: Commit[]
  open: number
  low: number
  high: number
  close: number | null
  average: number | null
  increases: number
  decreases: number
  reversal: number
}

type Reading = { c: Commit; value: number }
type Swing = {
  open: number
  low: number
  high: number
  balance: number
  increases: number
  decreases: number
}
const corrective = ['fix', 'regression', 'revert', 'defect']

/**
 * Read the net complexity change, leaving baseline inventories unmeasured.
 * @param c - Analyzed commit.
 * @returns Complexity delta or undefined where it was not measured.
 */
function complexityDelta(c: Commit) {
  return c.baseline ? undefined : c.complexity?.delta
}

/**
 * Flag a defect signal, leaving rule-only reviews unmeasured.
 * @param c - Analyzed commit.
 * @returns One, zero or undefined where the diff was not reviewed.
 */
function defectSignal(c: Commit) {
  return c.reviewed === 'rules'
    ? undefined
    : Number(c.findings.some((f) => f.rule === 'DIFF defect signal'))
}

/**
 * Flag a change with at least one review finding.
 * @param c - Analyzed commit.
 * @returns One when any finding exists, otherwise zero.
 */
function reviewFinding(c: Commit) {
  return Number(c.findings.length > 0)
}

/**
 * Flag a change whose type repairs earlier work.
 * @param c - Analyzed commit.
 * @returns One for corrective types, otherwise zero.
 */
function correctiveChange(c: Commit) {
  return Number(corrective.includes(c.type))
}

const readers: Record<QualityMeasure, (c: Commit) => number | undefined> = {
  'Cyclomatic complexity': complexityDelta,
  'DIFF defect signals': defectSignal,
  'Review findings': reviewFinding,
  'Corrective changes': correctiveChange,
}

/**
 * Translate changes into a metric while preserving gaps in review coverage.
 * @param rows - Analyzed commits of one period.
 * @param measure - Selected quality measure.
 * @returns One reading per commit with available evidence, in input order.
 */
function observations(rows: Commit[], measure: QualityMeasure): Reading[] {
  const read = readers[measure]
  return rows.flatMap((c) => {
    const value = read(c)
    return value === undefined ? [] : [{ c, value }]
  })
}
/**
 * Map a calendar key to a comparable interval number.
 * @param date - UTC year, month or day key.
 * @returns Period index at the supplied precision.
 */
function ordinal(date: string) {
  if (date.length === 4) return Number(date)
  if (date.length === 10) return Date.parse(date) / 86400000
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5))
}

/**
 * Add a list of numbers.
 * @param values - Numbers to add.
 * @returns Their total, or zero for an empty list.
 */
function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0)
}

/**
 * Reject an averaging window that cannot span whole periods.
 * @param window - Consecutive periods per average.
 * @throws If the averaging window is not a positive safe integer.
 */
function requireWindow(window: number) {
  if (!Number.isSafeInteger(window) || window < 1)
    throw new RangeError('Expected a positive moving average window')
}

/**
 * Group dated, comparable changes into calendar periods in chronological order.
 * @param commits - Commits to aggregate.
 * @param precision - Length of the UTC date prefix.
 * @returns Commits by period key, oldest period first.
 */
function calendar(commits: Commit[], precision: number) {
  const dated = commits
    .filter((c) => c.parents.length < 2 && !c.diffUnavailable)
    .map((c) => ({ c, time: Date.parse(c.committedAt ?? c.date) }))
    .filter((r) => Number.isFinite(r.time))
    .sort((a, b) => a.time - b.time)
  const periods = new Map<string, Commit[]>()
  for (const { c, time } of dated) {
    const key = new Date(time).toISOString().slice(0, precision)
    const list = periods.get(key) ?? []
    list.push(c)
    periods.set(key, list)
  }
  return periods
}

/**
 * Follow a running balance through one period.
 * @param values - Signed changes in chronological order.
 * @param open - Balance carried into the period.
 * @returns Opening and closing balance, extremes and gross movement.
 */
function swing(values: number[], open: number): Swing {
  const range = { open, low: open, high: open, balance: open }
  const totals = { increases: 0, decreases: 0 }
  for (const value of values) {
    range.balance += value
    totals.increases += Math.max(value, 0)
    totals.decreases += Math.max(-value, 0)
    range.low = Math.min(range.low, range.balance)
    range.high = Math.max(range.high, range.balance)
  }
  return { ...range, ...totals }
}

/**
 * Close a period on its balance or on the share of flagged changes.
 * @param complexity - Whether the measure is a running balance.
 * @param range - Balance trajectory of the period.
 * @param selected - Changes with a non-zero observation.
 * @param eligible - Changes with any observation.
 * @returns The closing value, or null without eligible changes.
 */
function closing(
  complexity: boolean,
  range: Swing,
  selected: number,
  eligible: number,
) {
  if (!eligible) return null
  return complexity ? range.balance : (100 * selected) / eligible
}

/**
 * Describe one calendar period before any moving average is known.
 * @param date - Period key.
 * @param rows - Commits in the period.
 * @param seen - Readings of those commits with available evidence.
 * @param range - Balance trajectory of the period.
 * @param complexity - Whether the measure is a running balance.
 * @returns The period with its eligible denominator and linked commits.
 */
function describePeriod(
  date: string,
  rows: Commit[],
  seen: Reading[],
  range: Swing,
  complexity: boolean,
): Period {
  const selected = seen.filter((r) => r.value !== 0).map((r) => r.c)
  return {
    date,
    rows,
    eligible: seen.length,
    selected,
    open: range.open,
    low: range.low,
    high: range.high,
    close: closing(complexity, range, selected.length, seen.length),
    increases: range.increases,
    decreases: range.decreases,
    reversal: Math.min(range.increases, range.decreases),
    average: null,
  }
}

/**
 * Carry the complexity balance through consecutive periods.
 * @param periods - Commits by period key, oldest first.
 * @param measure - Metric being plotted.
 * @returns Chronological periods without moving averages.
 */
function trajectory(periods: Map<string, Commit[]>, measure: QualityMeasure) {
  const complexity = measure === qualityMeasures[0]
  const series: Period[] = []
  let balance = 0
  for (const [date, rows] of periods) {
    const seen = observations(rows, measure)
    const deltas = complexity ? seen.map((r) => r.value) : []
    const range = swing(deltas, balance)
    balance = range.balance
    series.push(describePeriod(date, rows, seen, range, complexity))
  }
  return series
}

/**
 * Require a full run of adjacent, measured periods.
 * @param sample - Trailing periods ending at the one being averaged.
 * @param window - Consecutive periods per average.
 * @returns Whether the sample spans exactly the window without gaps.
 */
function complete(sample: Period[], window: number) {
  const ordinals = sample.map((p) => ordinal(p.date))
  return (
    sample.length === window &&
    Math.max(...ordinals) - Math.min(...ordinals) === window - 1 &&
    sample.every((p) => p.close !== null)
  )
}

/**
 * Average a complete window, pooling counts for rate measures.
 * @param sample - Trailing periods ending at the one being averaged.
 * @param window - Consecutive periods per average.
 * @param complexity - Whether the measure is a running balance.
 * @returns The moving average, or null for an incomplete window.
 */
function rolling(sample: Period[], window: number, complexity: boolean) {
  if (!complete(sample, window)) return null
  if (complexity) return sum(sample.map((p) => Number(p.close))) / window
  return (
    (100 * sum(sample.map((p) => p.selected.length))) /
    sum(sample.map((p) => p.eligible))
  )
}

/**
 * Build period trajectories and complete-window averages before filtering visible dates.
 * @param commits - Commits to aggregate.
 * @param measure - Metric being plotted.
 * @param window - Consecutive periods per average.
 * @param precision - Length of the UTC date prefix.
 * @param scope - Visible date prefix.
 * @returns Chronological periods with measurements and linked commits.
 * @throws If the averaging window is not a positive safe integer.
 */
export function qualitySeries(
  commits: Commit[],
  measure: QualityMeasure,
  window: number,
  precision: 4 | 7 | 10 = 7,
  scope = '',
): Period[] {
  requireWindow(window)
  const complexity = measure === qualityMeasures[0]
  const series = trajectory(calendar(commits, precision), measure)
  series.forEach((period, index) => {
    const sample = series.slice(Math.max(0, index + 1 - window), index + 1)
    period.average = rolling(sample, window, complexity)
  })
  // Zoom only the viewport. Keep the same balance and rolling history at its edges.
  return series.filter((point) => point.date.startsWith(scope))
}

/**
 * Number a period that may be absent from the series.
 * @param period - Period at a requested position, if any.
 * @returns Its interval number, or NaN when the position is empty.
 */
function ordinalOf(period: Period | undefined) {
  return period ? ordinal(period.date) : NaN
}

/**
 * Look up the preceding calendar close without bridging gaps.
 * @param series - Ordered period series.
 * @param index - Current period position.
 * @returns Previous close or null when unavailable.
 */
export function previousPeriod(series: Period[], index: number) {
  const prior = series[index - 1]
  const gap = ordinalOf(series[index]) - ordinalOf(prior)
  return prior && gap === 1 ? prior.close : null
}
