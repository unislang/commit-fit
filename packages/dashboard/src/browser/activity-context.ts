/** @file Compare a group's measured activity to its own earlier active months. */
export const scale = {
  sparse: { label: 'Limited history', mark: '·', fill: '#e4e9f0' },
  below: { label: 'Below normal', mark: '↓', fill: '#c1ddff' },
  typical: { label: 'Normal range', mark: '=', fill: '#bde8dc' },
  above: { label: 'Above normal', mark: '↑', fill: '#ffe19e' },
  spike: { label: 'At least double', mark: '↑↑', fill: '#a23820' },
} as const
export type MonthContext = { band: keyof typeof scale; explanation: string }
const monthKey = /^\d{4}-(0[1-9]|1[0-2])$/

/**
 * Classify a measured ratio against the bounds displayed in the legend.
 * @param ratio - Monthly total divided by its historical median.
 * @returns A distinct legend key.
 */
function classify(ratio: number) {
  if (ratio >= 2) return 'spike'
  if (ratio > 1.5) return 'above'
  return ratio < 0.5 ? 'below' : 'typical'
}
/**
 * Compare each month with the median of up to six prior observations, excluding itself.
 * @param totals - Active month totals for one row over the full filtered history.
 * @returns Chronologically stable comparisons even when paging and resizing.
 */
export function monthlyContext(totals: ReadonlyMap<string, number>) {
  const history: number[] = []
  const result = new Map<string, MonthContext>()
  for (const month of [...totals.keys()].sort()) {
    const current = Number(totals.get(month))
    const sample = history.slice(-6).sort((a, b) => a - b)
    const count = sample.length
    const median =
      (Number(sample[Math.floor((count - 1) / 2)]) +
        Number(sample[Math.floor(count / 2)])) /
      2
    if (monthKey.test(month)) {
      history.push(current)
      if (count >= 3 && median > 0) {
        const band = classify(current / median)
        result.set(month, {
          band,
          explanation:
            scale[band].label +
            ' · ' +
            current.toLocaleString() +
            ' vs ' +
            median.toLocaleString() +
            ' median across ' +
            String(count) +
            ' prior active months.',
        })
        continue
      }
    }
    result.set(month, {
      band: 'sparse',
      explanation:
        'Limited history · Need three earlier active months and a positive median.',
    })
  }
  return result
}
