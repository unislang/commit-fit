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

/**
 * Translate a change into a metric while preserving gaps in review coverage.
 * @param c - Analyzed commit.
 * @param measure - Selected quality measure.
 * @returns Observation or undefined where evidence is unavailable.
 */
function observation(c: Commit, measure: QualityMeasure) {
  switch (measure) {
    case 'Cyclomatic complexity':
      return c.baseline ? undefined : c.complexity?.delta
    case 'DIFF defect signals':
      return c.reviewed === 'rules'
        ? undefined
        : Number(c.findings.some((f) => f.rule === 'DIFF defect signal'))
    case 'Review findings':
      return Number(c.findings.length > 0)
    case 'Corrective changes':
      return Number(['fix', 'regression', 'revert', 'defect'].includes(c.type))
  }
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
  if (!Number.isSafeInteger(window) || window < 1)
    throw new RangeError('Expected a positive moving average window')
  const dates = commits
    .filter((c) => c.parents.length < 2 && !c.diffUnavailable)
    .map((c) => ({ c, time: Date.parse(c.committedAt ?? c.date) }))
    .filter((r) => Number.isFinite(r.time))
    .sort((a, b) => a.time - b.time)
  const periods = new Map<string, Commit[]>()
  for (const { c, time } of dates) {
    const key = new Date(time).toISOString().slice(0, precision)
    const list = periods.get(key) ?? []
    list.push(c)
    periods.set(key, list)
  }
  const trajectory: Period[] = []
  const complexity = measure === qualityMeasures[0]
  let balance = 0
  for (const [date, rows] of periods) {
    const open = balance
    let low = open,
      high = open,
      eligible = 0,
      increases = 0,
      decreases = 0
    const selected: Commit[] = []
    for (const c of rows) {
      const value = observation(c, measure)
      if (value === undefined) continue
      eligible++
      if (value !== 0) selected.push(c)
      if (complexity) {
        balance += value
        increases += Math.max(value, 0)
        decreases += Math.max(-value, 0)
        low = Math.min(low, balance)
        high = Math.max(high, balance)
      }
    }
    const close = eligible
      ? complexity
        ? balance
        : (100 * selected.length) / eligible
      : null
    const period: Period = {
      date,
      rows,
      eligible,
      selected,
      open,
      low,
      high,
      close,
      increases,
      decreases,
      reversal: Math.min(increases, decreases),
      average: null,
    }
    trajectory.push(period)
    const sample = trajectory.slice(-window)
    const first = sample[0]
    if (
      first &&
      sample.length === window &&
      ordinal(date) - ordinal(first.date) === window - 1 &&
      sample.every((p) => p.close !== null)
    ) {
      period.average = complexity
        ? sample.reduce((n, p) => n + Number(p.close), 0) / window
        : (100 * sample.reduce((n, p) => n + p.selected.length, 0)) /
          sample.reduce((n, p) => n + p.eligible, 0)
    }
  }
  // Zoom only the viewport. Keep the same balance and rolling history at its edges.
  return trajectory.filter((point) => point.date.startsWith(scope))
}
/**
 * Look up the preceding calendar close without bridging gaps.
 * @param series - Ordered period series.
 * @param index - Current period position.
 * @returns Previous close or null when unavailable.
 */
export function previousPeriod(series: Period[], index: number) {
  const current = series[index],
    prior = series[index - 1]
  if (!prior || !current || ordinal(current.date) !== ordinal(prior.date) + 1)
    return null
  return prior.close
}
