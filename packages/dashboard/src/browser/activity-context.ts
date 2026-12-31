/** @file Compare a group's measured activity to its own earlier active months. */
import { text } from './locale.js'
export const scale = {
  sparse: { label: text('sparse'), mark: '·', fill: '#e4e9f0' },
  below: { label: text('below'), mark: '↓', fill: '#c1ddff' },
  typical: { label: text('Normal range'), mark: '=', fill: '#bde8dc' },
  above: { label: text('above'), mark: '↑', fill: '#ffe19e' },
  spike: { label: text('spike'), mark: '↑↑', fill: '#a23820' },
} as const
export type MonthContext = { band: keyof typeof scale; explanation: string }
const monthKey = /^\d{4}-(0[1-9]|1[0-2])$/

/**
 * Classify a measured ratio against the bounds displayed in the legend.
 * @param ratio - Monthly total divided by its historical median.
 * @returns A distinct legend key.
 */
function classify(ratio: number) {
  if (ratio > 1.5) return elevated(ratio)
  return ratio < 0.5 ? 'below' : 'typical'
}
/**
 * Separate a spike from an ordinary rise above the normal range.
 * @param ratio - Ratio already above the normal range.
 * @returns The spike key from twice the median, otherwise the above key.
 */
function elevated(ratio: number) {
  return ratio >= 2 ? 'spike' : 'above'
}
/**
 * Describe a month lacking enough earlier activity to compare against.
 * @returns The sparse band with its explanation.
 */
function sparse(): MonthContext {
  return { band: 'sparse', explanation: text('lack') }
}
/**
 * Compare one month's total with the median of its earlier sample.
 * @param current - Total measured for the month.
 * @param sample - Up to six earlier totals in ascending order.
 * @returns The band and explanation shown for the month.
 */
function compare(current: number, sample: readonly number[]): MonthContext {
  const count = sample.length
  const median =
    (Number(sample[Math.floor((count - 1) / 2)]) +
      Number(sample[Math.floor(count / 2)])) /
    2
  if (count < 3 || median <= 0) return sparse()
  const band = classify(current / median)
  return {
    band,
    explanation: text('median', {
      label: scale[band].label,
      current,
      median,
      count,
    }),
  }
}
/**
 * Classify one month and add it to the history used by later months.
 * @param history - Earlier valid totals, extended with this month when valid.
 * @param month - Month key to validate.
 * @param current - Total measured for the month.
 * @returns The band and explanation shown for the month.
 */
function observe(history: number[], month: string, current: number) {
  if (!monthKey.test(month)) return sparse()
  const sample = history.slice(-6).sort((a, b) => a - b)
  history.push(current)
  return compare(current, sample)
}
/**
 * Compare each month with the median of up to six prior observations, excluding itself.
 * @param totals - Active month totals for one row over the full filtered history.
 * @returns Chronologically stable comparisons even when paging and resizing.
 */
export function monthlyContext(totals: ReadonlyMap<string, number>) {
  const history: number[] = []
  const result = new Map<string, MonthContext>()
  for (const month of [...totals.keys()].sort())
    result.set(month, observe(history, month, Number(totals.get(month))))
  return result
}
