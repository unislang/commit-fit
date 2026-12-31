/** @file Chart one concern's running amount above what each period added and removed. */
import type { BarSeriesOption, EChartsOption, LineSeriesOption } from 'echarts'
import type { ConcernKey, ConcernTotal } from '@commit-fit/reporting'
import { chartMotion } from './chart-motion.js'
import { concernCopy } from './concerns.js'
import { number } from './locale.js'
import { colors } from './palette.js'

/**
 * Show an explicit sign so direction never depends on color.
 * @param value - Signed amount.
 * @returns Localized number with a leading plus or minus.
 */
export function signedAmount(value: number) {
  const magnitude = number(Math.abs(Math.round(value)))
  return value > 0 ? '+' + magnitude : value < 0 ? '−' + magnitude : magnitude
}

/**
 * Accumulate each period's movement from the start of the selection.
 * @param totals - Period totals in chronological order.
 * @returns Running net amount at the close of every period.
 */
export function cumulative(totals: readonly ConcernTotal[]) {
  let balance = 0
  return totals.map((t) => (balance += t.added - t.removed))
}

/**
 * Word the direction of a net complexity change.
 * @param change - Net amount across the selection.
 * @returns A verb phrase for growth, reduction or no net change.
 */
function verb(change: number) {
  return change > 0 ? 'grew by' : change < 0 ? 'fell by' : 'changed by'
}

/**
 * State the overall movement of a concern across a span.
 * @param key - Concern being followed.
 * @param change - Net amount across the selection.
 * @param span - Wording for the covered periods.
 * @returns One headline sentence.
 */
function headline(key: ConcernKey, change: number, span: string) {
  if (key !== 'complexity')
    return `${number(change)} ${concernCopy[key].noun} ${span}`
  return `Complexity ${verb(change)} ${signedAmount(change)} ${span}`
}

/**
 * Decide whether a period measured anything for the followed concern.
 * @param total - One period.
 * @returns True when the period added, removed or holds a measured level.
 */
const measured = (total: ConcernTotal) =>
  total.added !== 0 || total.removed !== 0 || Number(total.level) > 0

/**
 * Word the periods a selection covers.
 * @param totals - Period totals in chronological order.
 * @returns A range for several periods, or the single period.
 */
function spanOf(totals: readonly ConcernTotal[]) {
  const dates = totals.map((t) => t.date)
  return dates.length > 1
    ? `from ${String(dates[0])} to ${String(dates.at(-1))}`
    : `in ${String(dates[0])}`
}

/**
 * Locate the period with the largest net increase.
 * @param net - Net amount per period.
 * @returns Its position, or -1 when no period added on balance.
 */
function peakOf(net: readonly number[]) {
  const peak = net.indexOf(Math.max(...net))
  return Number(net[peak]) > 0 ? peak : -1
}

/**
 * Name the heaviest period with its amount.
 * @param key - Concern being followed.
 * @param steepest - The heaviest period, if any period added on balance.
 * @returns Supporting text for the headline.
 */
function peakNote(key: ConcernKey, steepest: ConcernTotal | undefined) {
  if (!steepest) return 'No period added complexity on balance'
  const amount = signedAmount(steepest.added - steepest.removed)
  return `${concernCopy[key].peak}: ${steepest.date} (${amount})`
}

/**
 * State the latest measured level for concerns that have one.
 * @param totals - Period totals in chronological order.
 * @returns Text appended to the detail line, or an empty string.
 */
function levelNote(totals: readonly ConcernTotal[]) {
  const level = totals.map((t) => t.level).at(-1)
  return typeof level === 'number'
    ? ` · Measured level now ${number(level)}`
    : ''
}

/**
 * Summarize the trajectory in one sentence and locate the heaviest period.
 * @param totals - Period totals in chronological order.
 * @param key - Concern being followed.
 * @returns Headline, supporting detail and the index of the largest net increase.
 */
export function growthSummary(
  totals: readonly ConcernTotal[],
  key: ConcernKey,
) {
  const copy = concernCopy[key]
  if (!totals.some(measured))
    return { headline: copy.empty, detail: copy.hint, peak: -1 }
  const net = totals.map((t) => t.added - t.removed)
  const peak = peakOf(net)
  const change = net.reduce((sum, value) => sum + value, 0)
  return {
    headline: headline(key, change, spanOf(totals)),
    detail: peakNote(key, totals[peak]) + levelNote(totals),
    peak,
  }
}

/**
 * Build table rows that mirror the plotted values.
 * @param totals - Period totals in chronological order.
 * @returns Period, amount so far, added, removed, measured level and commits per row.
 */
export function growthRows(totals: readonly ConcernTotal[]) {
  const running = cumulative(totals)
  return totals.map((t, index) => [
    t.date,
    signedAmount(Number(running[index])),
    signedAmount(t.added),
    signedAmount(-t.removed),
    t.level === null ? '—' : number(t.level),
    number(t.commits.length),
  ])
}

const label = { color: colors.axis, hideOverlap: true }
const heading = { fontSize: 13, fontWeight: 600, color: colors.axis } as const
const grid = [
  { left: 64, right: 24, top: 28, height: '42%' },
  { left: 64, right: 24, bottom: 34, height: '24%' },
]
/**
 * Title the two panels in the words of the followed concern.
 * @param key - Concern being followed.
 * @returns Titles for the running line and the period bars.
 */
function titles(key: ConcernKey) {
  const copy = concernCopy[key]
  return [
    { text: copy.line, left: 0, top: 0, textStyle: heading },
    { text: copy.bars, left: 0, top: '56%', textStyle: heading },
  ]
}

/**
 * Describe one movement series on the lower panel.
 * @param name - Series name shown in tooltips.
 * @param color - Fill color.
 * @param data - One value per period.
 * @returns A stacked bar series bound to the second grid.
 */
function bars(name: string, color: string, data: number[]): BarSeriesOption {
  return {
    type: 'bar',
    name,
    data,
    stack: 'movement',
    xAxisIndex: 1,
    yAxisIndex: 1,
    barMaxWidth: 22,
    itemStyle: { color, borderRadius: 2 },
  }
}

/**
 * Draw the running amount as a line and mark the period shown elsewhere in the story.
 * @param totals - Period totals in chronological order.
 * @param selected - Highlighted period position, or -1 for none.
 * @param name - Series name shown in tooltips.
 * @returns Line series for the upper panel.
 */
function level(
  totals: readonly ConcernTotal[],
  selected: number,
  name: string,
): LineSeriesOption {
  const marked = totals.slice(selected, selected + 1).map((t) => t.date)
  return {
    type: 'line',
    name,
    data: cumulative(totals),
    symbol: 'circle',
    symbolSize: 7,
    color: colors.cobalt,
    lineStyle: { width: 3 },
    areaStyle: { opacity: 0.08 },
    markLine: {
      symbol: 'none',
      silent: true,
      label: { formatter: marked.join(''), color: colors.ink },
      lineStyle: { color: colors.ink, type: 'dashed' },
      data: marked.map((xAxis) => ({ xAxis })),
    },
  }
}

/**
 * List the series for a concern: its running line, what each period added and, for complexity, removed.
 * @param totals - Period totals in chronological order.
 * @param selected - Period highlighted across the story, or -1 for none.
 * @param key - Concern being followed.
 * @returns Line and bar series.
 */
function series(
  totals: readonly ConcernTotal[],
  selected: number,
  key: ConcernKey,
) {
  const copy = concernCopy[key]
  const added = totals.map((t) => t.added)
  if (key !== 'complexity')
    return [
      level(totals, selected, copy.line),
      bars(copy.label, colors.warning, added),
    ]
  return [
    level(totals, selected, copy.line),
    bars('Added', colors.warning, added),
    bars(
      'Removed',
      colors.positive,
      totals.map((t) => -t.removed),
    ),
  ]
}

/**
 * Stack two aligned panels: the running amount as a line and each period's movement as bars.
 * @param totals - Period totals in chronological order.
 * @param selected - Period highlighted across the story, or -1 for none.
 * @param key - Concern being followed.
 * @returns ECharts options with a shared period axis.
 */
export function growthOptions(
  totals: readonly ConcernTotal[],
  selected: number,
  key: ConcernKey,
): EChartsOption {
  const dates = totals.map((t) => t.date)
  return {
    ...chartMotion(),
    aria: { enabled: true },
    tooltip: { trigger: 'axis', renderMode: 'richText', confine: true },
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    grid,
    title: titles(key),
    xAxis: [
      { type: 'category', data: dates, axisLabel: { show: false } },
      { type: 'category', data: dates, gridIndex: 1, axisLabel: label },
    ],
    yAxis: [
      { type: 'value', minInterval: 1, axisLabel: label },
      { type: 'value', gridIndex: 1, minInterval: 1, axisLabel: label },
    ],
    series: series(totals, selected, key),
  }
}
