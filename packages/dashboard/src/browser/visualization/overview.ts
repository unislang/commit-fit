/** @file Bind overview charts, their table counterparts and contributor drill-down to a selection. */
import { selectionSummary } from '@commit-fit/reporting'
import { flaggedLog, jump } from '../personas.js'
import { colors } from '../palette.js'
import { contributionPanel } from '../contribution-panel.js'
import { contributorHistory } from '../contributor-history.js'
import { paginate } from '../pagination.js'
import { diffSummary, plotted } from '../diff-summary.js'
import { chronologicalOrder, diffTimeline } from '../diff-timeline.js'
import { chartMotion } from '../chart-motion.js'
import { chartTable } from '../chart-table.js'
import { hotspotList } from '../hotspots.js'

import {
  el,
  requiredElement,
  clear,
  button,
  input,
  controls,
} from '../element.js'
import {
  keys as dimensionKeys,
  defaults,
  bucket,
  type Commit,
  type Report,
} from '@commit-fit/domain'
import { init, use } from 'echarts/core'
import { BarChart } from 'echarts/charts'
import {
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  TooltipComponent,
} from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import type * as Charts from 'echarts'

use([
  BarChart,
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  TooltipComponent,
  SVGRenderer,
])

/**
 * Format numeric labels using the active locale.
 * @param n - Numeric value.
 * @returns Localized display text.
 */
const fmt = (n: number) => n.toLocaleString()

/**
 * Show an explicit plus sign for increases.
 * @param n - Signed change.
 * @returns Localized signed display value.
 */
export const signed = (n: number) => (n > 0 ? '+' + fmt(n) : fmt(n))

/**
 * Distinguish a missing comparison from an actual zero change in complexity.
 * @param measured - Changes with measured functions and a prior version.
 * @param total - Available diffs in the current selection.
 */
function complexitySummary(measured: number, total: number) {
  const caption = requiredElement('#complexity-summary')
  caption.classList.toggle('empty-state', measured === 0)
  caption.textContent = measured
    ? fmt(measured) +
      ' of ' +
      fmt(total) +
      ' compared · Excludes baselines. Above zero means more branches.'
    : 'No complexity comparisons. Include changes to supported code with a prior version. View data to check each commit.'
}

/**
 * Connect the overview to the application without owning navigation or filter state.
 * @param data - Repository snapshot.
 * @param filter - Select a dimension.
 * @param openDiff - Open a single commit.
 * @param find - Reset and open a contributor change.
 * @param browseFiles - Switch the hotspot list to files for the current selection.
 * @returns A renderer for an immutable history selection.
 */
export function overview(
  data: Report,
  filter: (key: string, value: string) => void,
  openDiff: (id: string) => void,
  find: (id: string) => void,
  browseFiles: () => void,
) {
  const ranges = data.ranges ?? defaults.ranges
  const { files: fileBounds, lines: lineBounds } = ranges
  /**
   * Apply the report’s range settings to a dimension.
   * @param c - Commit to group.
   * @param key - Dimension label.
   * @returns Labels used by both charts and filters.
   * @throws For unsupported dimensions.
   */
  const keys = (c: Commit, key: string) => dimensionKeys(c, key, ranges)
  const { dim } = controls()
  const areaSearch = input('#findArea')
  const groupRows = hotspotList(
    {
      container: requiredElement('#areas'),
      status: requiredElement('#areaCount'),
      prev: button('#prevAreas'),
      next: button('#nextAreas'),
      find: areaSearch,
      expand: input('#expandPaths'),
    },
    (value) => {
      filter(dim.value, value)
    },
  )
  const compare = contributionPanel(
    requiredElement('#contributions'),
    data,
    find,
  )
  const filesChart = init(requiredElement('#files'), undefined, {
    renderer: 'svg',
  })
  const linesChart = init(requiredElement('#lines'), undefined, {
    renderer: 'svg',
  })
  const complexityChart = init(requiredElement('#complexity'), undefined, {
    renderer: 'svg',
  })
  const timeline = init(requiredElement('#chart'), undefined, {
    renderer: 'svg',
  })
  const diff = init(requiredElement('#diff'), undefined, { renderer: 'svg' })
  const observer = new ResizeObserver(() => {
    for (const chart of [
      filesChart,
      linesChart,
      timeline,
      complexityChart,
      diff,
    ])
      chart.resize()
  })
  for (const id of ['#files', '#lines', '#chart', '#complexity', '#diff'])
    observer.observe(requiredElement(id))
  /**
   * Bind chart clicks to the corresponding dimension filter.
   * @param chart - ECharts instance.
   * @param dimension - Dimension represented by the bars.
   */
  function selectBar(chart: Charts.ECharts, dimension: string) {
    chart.on('click', (params) => {
      if (params.componentType === 'series') filter(dimension, params.name)
    })
  }
  selectBar(filesChart, 'Files')
  selectBar(linesChart, 'Lines')
  selectBar(timeline, 'Month')
  selectBar(complexityChart, 'Commit')
  const diffCounts = requiredElement('#diff-summary')
  let diffPage: Commit[] = []
  diff.on('datazoom', () => {
    diffSummary(diffCounts, plotted(diffPage, diff.getOption().dataZoom))
  })
  diff.on('click', (params) => {
    if (params.componentType === 'series') openDiff(params.name)
  })
  const tables = {
    Diff: chartTable(
      {
        toggle: button('#diff-toggle'),
        tableArea: requiredElement('#diff-data'),
        plot: requiredElement('#diff'),
      },
      'Line changes',
      ['Commit', 'Date', 'Author', 'Summary', 'Files', 'Added', 'Deleted'],
      openDiff,
    ),
    Files: tableFor('files', 'Files', ['Files', 'Commits', 'Share']),
    Lines: tableFor('lines', 'Lines', ['Lines', 'Commits', 'Share']),
    Month: tableFor('chart', 'Month', ['Month', 'All', 'Flagged']),
    Commit: tableFor('complexity', 'Commit', [
      'Commit',
      'Date',
      'Complexity change',
    ]),
  }
  /**
   * Wire a chart to its equivalent selectable data table.
   * @param id - Chart element identifier.
   * @param key - Filter dimension.
   * @param headings - Table column labels.
   * @returns A function updating the matching rows.
   * @throws If a required table control is missing.
   */
  function tableFor(id: string, key: string, headings: string[]) {
    return chartTable(
      {
        toggle: button('#' + id + '-toggle'),
        tableArea: requiredElement('#' + id + '-data'),
        plot: requiredElement('#' + id),
      },
      key,
      headings,
      (value) => {
        filter(key, value)
      },
    )
  }

  /**
   * Bind a nonzero count to its corresponding log or overview destination.
   * @param box - Metric card.
   * @param label - Accessible display label.
   * @param n - Number of items.
   */
  function cardAction(box: HTMLElement, label: string, n: number) {
    const heading = el(box, 'small')
    if (!n) heading.textContent = label
    else if (label === 'Commits' || label === 'Flagged commits') {
      const link = el(heading, 'a', label)
      link.href = label === 'Commits' ? '#changes' : flaggedLog
      link.setAttribute(
        'aria-label',
        label + ' · ' + fmt(n) + ' · Open change log',
      )
    } else {
      const action = el(heading, 'button', label)
      const files = label === 'Unique files'
      action.setAttribute(
        'aria-label',
        label + (files ? ' · Browse file hotspots' : ' · View timeline'),
      )
      action.onclick = () => {
        if (files) browseFiles()
        jump(requiredElement(files ? '#hotspots' : '#historyCard'))
      }
    }
  }
  /**
   * Refresh the four selection totals and their destinations.
   * @param summary - Counts for the active history.
   * @param count - Selected revisions.
   */
  function drawMetrics(
    summary: ReturnType<typeof selectionSummary>,
    count: number,
  ) {
    const { authors, added, deleted, files, flagged } = summary
    const metrics = clear('#metrics')
    for (const [label, n, description] of [
      [
        'Commits',
        count,
        fmt(authors.size) +
          (authors.size === 1 ? ' contributor' : ' contributors'),
      ],
      [
        'Lines changed',
        added + deleted,
        '+' + fmt(added) + '  /  −' + fmt(deleted),
      ],
      ['Unique files', files, files ? 'File hotspots' : 'No changed files'],
      ['Flagged commits', flagged, flagged ? 'With alerts' : 'No alerts'],
    ] as const) {
      const box = el(metrics, 'article')
      cardAction(box, label, n)
      el(box, 'strong', fmt(n))
      el(box, 'small', description)
    }
  }
  return (rows: Commit[]) => {
    const summary = selectionSummary(
      rows,
      (c) => keys(c, dim.value),
      ['Folder', 'Area', 'File', 'Project', 'Language'].includes(dim.value),
    )
    const { authors, months, groups } = summary
    const diffs = rows.filter((c) => !c.diffUnavailable)
    drawMetrics(summary, rows.length)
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
    /**
     * Populate a range chart and its corresponding table.
     * @param chart - Chart instance.
     * @param dimension - Grouping dimension.
     * @param bounds - Inclusive bucket boundaries.
     * @param color - Series color.
     */
    function distribution(
      chart: Charts.ECharts,
      dimension: 'Files' | 'Lines',
      bounds: number[],
      color: string,
    ) {
      requiredElement('#' + dimension.toLowerCase()).style.minHeight =
        String((bounds.length + 1) * 29) + 'px'
      const labels = [...bounds, Infinity].map((n) => bucket(n, bounds))
      const totals = new Map<string, number>()
      for (const c of diffs)
        for (const group of keys(c, dimension))
          totals.set(group, (totals.get(group) ?? 0) + 1)
      const counts = labels.map((label) => totals.get(label) ?? 0)
      /**
       * Express a bucket count relative to the active selection.
       * @param n - Bucket count.
       * @returns Formatted percentage.
       */
      const percent = (n: number) =>
        String(Math.round((100 * n) / Math.max(1, diffs.length))) + '%'
      tables[dimension](
        labels.map((label) => {
          const n = totals.get(label) ?? 0
          return [label, fmt(n), percent(n)]
        }),
      )
      const bars: Charts.BarSeriesOption = {
        name: 'Commits',
        type: 'bar',
        data: counts,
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
            const n = counts[dataIndex] ?? 0
            return fmt(n) + ' · ' + percent(n)
          },
        },
      }
      const option: Charts.EChartsOption = {
        aria: { enabled: true },
        tooltip,
        grid: { left: 98, right: 90, top: 10, bottom: 4 },
        yAxis: { ...axis, type: 'category', inverse: true, data: labels },
        xAxis: { type: 'value', show: false, minInterval: 1 },
        series: [bars],
        ...chartMotion(),
      }
      chart.setOption(option)
    }
    distribution(filesChart, 'Files', fileBounds, colors.positive)
    distribution(linesChart, 'Lines', lineBounds, colors.cobalt)
    const ordered = [...months.entries()].sort(([a], [b]) => a.localeCompare(b))
    paginate(
      requiredElement('#chart-pages'),
      ordered,
      'months',
      { size: 120, recent: true },
      (monthsPage) => {
        tables.Month(
          monthsPage.map(([month, stats]) => [
            month,
            fmt(stats.total),
            fmt(stats.flags),
          ]),
        )
        const activity: Charts.EChartsOption = {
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
          dataZoom:
            monthsPage.length > 12
              ? [
                  {
                    type: 'slider',
                    height: 16,
                    bottom: 4,
                    startValue: monthsPage.length - 12,
                    endValue: monthsPage.length - 1,
                  },
                ]
              : [],
          series: [
            {
              name: 'Commits',
              type: 'bar',
              barMaxWidth: 38,
              color: colors.positive,
              data: monthsPage.map(([, stats]) => stats.total),
            },
            {
              name: 'Flagged',
              type: 'bar',
              barMaxWidth: 38,
              color: colors.warning,
              data: monthsPage.map(([, stats]) => stats.flags),
            },
          ],
        }
        timeline.setOption(activity, true)
      },
    )
    paginate(
      requiredElement('#diff-pages'),
      chronologicalOrder(diffs),
      'diffs',
      { size: 100, recent: true },
      (commits) => {
        const { table, delta } = diffTimeline(commits)
        diffPage = commits
        diffSummary(diffCounts, plotted(commits, undefined))
        tables.Diff(table)
        diff.setOption(delta, true)
      },
    )
    requiredElement('#authorHeading').textContent =
      'Code changes over time' +
      (authors.size === 1 ? ' · ' + String(rows[0]?.name) : '')
    const measured = diffs.reduce(
      (sum, c) => sum + Number(Boolean(c.complexity && !c.baseline)),
      0,
    )
    complexitySummary(measured, diffs.length)
    paginate(
      requiredElement('#complexity-pages'),
      diffs,
      'commits',
      { size: 100, recent: true },
      (commits) => {
        tables.Commit(
          commits.map((c) => [
            c.id,
            c.date.slice(0, 10),
            c.baseline
              ? 'Baseline'
              : c.complexity
                ? signed(c.complexity.delta)
                : 'Unmeasured',
          ]),
        )
        const trend: Charts.EChartsOption = {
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
          series: [
            {
              type: 'bar',
              name: 'Complexity change',
              barMaxWidth: 32,
              data: commits.map((c) =>
                c.complexity && !c.baseline
                  ? {
                      value: c.complexity.delta,
                      itemStyle: {
                        color:
                          c.complexity.delta > 0
                            ? colors.negative
                            : colors.positive,
                      },
                    }
                  : null,
              ),
            },
          ],
        }
        complexityChart.setOption(trend, true)
      },
    )
    groupRows([...groups])
    compare(rows)
    contributorHistory(
      clear('#people'),
      data.profiles,
      authors,
      (author) => {
        filter('Author', author)
      },

      find,
    )
  }
}
