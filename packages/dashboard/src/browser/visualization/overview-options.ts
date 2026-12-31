/** @file Build chart options and matching distribution rows without relying on a mounted DOM. */
import type * as Charts from 'echarts'
import type { Commit } from '@commit-fit/domain'
import { colors } from '../palette.js'
import { number as fmt, text } from '../locale.js'
import { chartMotion } from '../chart-motion.js'
const axis = {
  axisLine: { show: false },
  axisTick: { show: false },
  axisLabel: { color: colors.axis },
}
const tooltip = {
  trigger: 'axis',
  renderMode: 'richText',
  confine: true,
  axisPointer: { type: 'shadow' },
} as const

type Month = [string, { total: number; flags: number }]

/**
 * Reveal the latest twelve months for longer selections.
 * @param count - Visible history length.
 * @returns Zoom controls when the timeline requires them.
 */
function monthZoom(count: number): Charts.DataZoomComponentOption[] {
  return count > 12
    ? [
        {
          type: 'slider',
          height: 16,
          bottom: 4,
          startValue: count - 12,
          endValue: count - 1,
        },
      ]
    : []
}
/**
 * Compare total and flagged activity for one timeline page.
 * @param monthsPage - Ordered month labels and counts.
 * @returns An accessible ECharts bar series per measure.
 */
export function monthlyOptions(monthsPage: Month[]): Charts.EChartsOption {
  return {
    tooltip,
    aria: { enabled: true },
    animation: false,
    grid: { top: 22, left: 46, right: 24, bottom: 54 },
    xAxis: {
      ...axis,
      type: 'category',
      data: monthsPage.map(([month]) => month),
    },
    yAxis: { ...axis, type: 'value', minInterval: 1 },
    dataZoom: monthZoom(monthsPage.length),
    series: [
      {
        name: text('Commits'),
        type: 'bar',
        barMaxWidth: 38,
        color: colors.positive,
        data: monthsPage.map(([, stats]) => stats.total),
      },
      {
        name: text('Flagged'),
        type: 'bar',
        barMaxWidth: 38,
        color: colors.warning,
        data: monthsPage.map(([, stats]) => stats.flags),
      },
    ],
  }
}
/**
 * Color one measured complexity change by its direction.
 * @param delta - Signed complexity change.
 * @returns Bar value with the color for an increase or a decrease.
 */
function deltaBar(delta: number) {
  return {
    value: delta,
    itemStyle: { color: delta > 0 ? colors.negative : colors.positive },
  }
}
/**
 * Preserve missing deltas as gaps, with separate colors for increases and decreases.
 * @param commits - Visible history.
 * @returns Complexity series with original revision order.
 */
function complexityBars(commits: Commit[]): Charts.BarSeriesOption {
  return {
    type: 'bar',
    name: 'Complexity change',
    barMaxWidth: 32,
    data: commits.map((c) =>
      c.complexity && !c.baseline ? deltaBar(c.complexity.delta) : null,
    ),
  }
}
/**
 * Describe revision-level complexity and an initial forty-commit window.
 * @param commits - Current page of comparable changes.
 * @returns Chart options sharing revision IDs with the table.
 */
export function complexityOptions(commits: Commit[]): Charts.EChartsOption {
  return {
    tooltip,
    aria: { enabled: true },
    animation: false,
    grid: { left: 55, right: 25, top: 24, bottom: 65 },
    xAxis: {
      ...axis,
      type: 'category',
      data: commits.map((c) => c.id),
      axisLabel: {
        /**
         * Shorten revision IDs for the chart axis.
         * @param id - Full revision ID.
         * @returns Seven-character prefix.
         */
        formatter: (id: string) => id.slice(0, 7),
        hideOverlap: true,
      },
    },
    yAxis: { ...axis, type: 'value', minInterval: 1 },
    dataZoom: [
      {
        type: 'slider',
        height: 18,
        startValue: Math.max(0, commits.length - 40),
        bottom: 3,
      },
    ],

    series: [complexityBars(commits)],
  }
}
/**
 * Build range totals and labels once for both representations.
 * @param labels - Configured bucket labels.
 * @param totals - Frequency of each bucket.
 * @param total - All revisions with available diffs.
 * @returns Numeric data and localized text rows.
 */
export function rangeRows(
  labels: string[],
  totals: ReadonlyMap<string, number>,
  total: number,
) {
  const counts = labels.map((label) => totals.get(label) ?? 0)
  const rows = labels.map((label, index) => {
    const count = Number(counts[index])
    return [
      label,
      fmt(count),
      String(Math.round((100 * count) / Math.max(1, total))) + '%',
    ]
  })
  return { labels, counts, rows }
}
/**
 * Bind count and share labels to their original bucket values.
 * @param data - Prepared table and bar data.
 * @param color - Series color.
 * @returns A labeled bar series.
 */
function rangeBars(
  data: ReturnType<typeof rangeRows>,
  color: string,
): Charts.BarSeriesOption {
  return {
    name: text('Commits'),
    type: 'bar',
    data: data.counts,
    barMaxWidth: 17,
    showBackground: true,
    backgroundStyle: { color: colors.track },
    itemStyle: { color, borderRadius: 4 },
    label: {
      show: true,
      position: 'right',
      color: colors.ink,
      /**
       * Include the count and share for the current range.
       * @param options - ECharts label context.
       * @returns Formatted bar label.
       */
      formatter: ({ dataIndex }) => {
        return data.rows[dataIndex]?.slice(1).join(' · ') ?? ''
      },
    },
  }
}
/**
 * Present ordered buckets with a shared vertical axis.
 * @param data - Prepared counts and text.
 * @param color - Series color.
 * @returns ECharts range options.
 */
export function rangeOptions(
  data: ReturnType<typeof rangeRows>,
  color: string,
): Charts.EChartsOption {
  return {
    aria: { enabled: true },
    tooltip,
    grid: { left: 98, right: 90, top: 10, bottom: 4 },
    yAxis: { ...axis, type: 'category', inverse: true, data: data.labels },
    xAxis: { type: 'value', show: false, minInterval: 1 },
    series: [rangeBars(data, color)],
    ...chartMotion(),
  }
}
