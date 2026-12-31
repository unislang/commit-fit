/** @file Translate before and after diff counts into aligned chart and table data. */

import { colors } from './palette.js'
import type * as Charts from 'echarts'
import type { Commit } from '@commit-fit/domain'
/**
 * Localize changed line totals.
 * @param value - Line count.
 * @returns Formatted count.
 */
const fmt = (value: number) => value.toLocaleString()
/**
 * Count the files and lines a revision changed.
 * @param c - Hovered commit.
 * @returns File count followed by added and deleted lines.
 */
function churn(c: Commit) {
  const files = c.files.length === 1 ? ' file · +' : ' files · +'
  return fmt(c.files.length) + files + fmt(c.added) + ' / −' + fmt(c.deleted)
}
/**
 * Describe the complexity of a revision as a starting score, a change or unmeasured.
 * @param c - Hovered commit.
 * @returns Complexity suffix for the tooltip.
 */
function score(c: Commit) {
  if (!c.complexity) return ' · CC unmeasured'
  return c.baseline
    ? ' · Baseline CC ' + fmt(c.complexity.after)
    : ' · ΔCC ' + fmt(c.complexity.delta)
}
/**
 * Summarize a revision for the chart tooltip.
 * @param c - Optional hovered commit.
 * @returns Readable summary or empty text.
 */
export function describe(c: Commit | undefined) {
  if (!c) return ''
  const text = [
    (c.committedAt ?? c.date).slice(0, 10) +
      ' · ' +
      c.name +
      ' · ' +
      c.id.slice(0, 9),
    c.title,
    c.summary.slice(0, 140),
    churn(c) + score(c),
  ]
  return text
    .map((line) =>
      line
        .replace(/[{}|\r\n]/g, ' ')
        .replace(/(.{52})/gu, '$1\n')
        .trim(),
    )
    .join('\n')
}
/**
 * Order a selection once before paging rather than sorting dates inside each view.
 * @param rows - Selected commits in repository order.
 * @returns Stable chronological order with original tie ordering.
 */
export function chronologicalOrder(rows: readonly Commit[]) {
  const times = new Map<Commit, number>()
  for (const c of rows) times.set(c, Date.parse(c.committedAt ?? c.date))
  return [...rows].sort((a, b) => Number(times.get(a)) - Number(times.get(b)))
}
/**
 * Align the current chart window with commit IDs.
 * @param chronological - Visible commits ordered by committer date.
 * @returns Equivalent table rows and ECharts options.
 */
export function diffTimeline(chronological: Commit[]) {
  const byId = new Map(
    chronological.map((c) => [c.id, (c.committedAt ?? c.date).slice(0, 10)]),
  )
  const table = chronological.map((c) => [
    c.id,
    String(byId.get(c.id)),
    c.name,
    c.summary,
    fmt(c.files.length),
    fmt(c.added),
    fmt(c.deleted),
  ])
  const delta: Charts.EChartsOption = {
    aria: { enabled: true },
    animation: false,
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      confine: true,
      axisPointer: { type: 'shadow' },
      /**
       * Resolve the hovered chart position to its revision summary.
       * @param params - ECharts tooltip event.
       * @returns Commit description.
       */
      formatter: (params) => {
        const [first] = [params].flat()
        return describe(chronological[first?.dataIndex ?? -1])
      },
    },
    grid: { top: 14, bottom: 68, left: 60, right: 24 },
    xAxis: {
      axisTick: { show: false },
      type: 'category',
      data: chronological.map((c) => c.id),
      axisLabel: {
        /**
         * Look up a readable tick label for a revision.
         * @param key - Full commit ID.
         * @returns Display label with short-ID fallback.
         */
        formatter: (key: string) => byId.get(key) ?? key.slice(0, 7),
        hideOverlap: true,
      },
    },
    yAxis: { axisTick: { show: false }, type: 'value', minInterval: 1 },
    dataZoom: [
      {
        type: 'slider',
        height: 18,
        bottom: 4,
        startValue: Math.max(0, chronological.length - 55),
        showDetail: false,
      },
    ],
    series: [
      {
        name: 'Added',
        type: 'bar',
        stack: 'diff',
        barMaxWidth: 25,
        color: colors.positive,
        data: chronological.map((c) => c.added),
      },
      {
        name: 'Deleted',
        type: 'bar',
        stack: 'diff',
        barMaxWidth: 25,
        color: colors.negative,
        data: chronological.map((c) => -c.deleted),
      },
    ],
  }

  return { table, delta }
}
