/** @file Bind overview charts, their table counterparts and contributor drill-down to a selection. */
import { selectionSummary, type GroupCounts } from '@commit-fit/reporting'
import { drawMetrics } from './metrics.js'
import { colors } from '../palette.js'
import { contributionPanel } from '../contribution-panel.js'
import { contributorHistory } from '../contributor-history.js'
import { paginate } from '../pagination.js'
import { diffSummary, plotted } from '../diff-summary.js'
import { chronologicalOrder, diffTimeline } from '../diff-timeline.js'
import {
  monthlyOptions,
  complexityOptions,
  rangeOptions,
  rangeRows,
} from './overview-options.js'
import { number as fmt } from '../locale.js'
import { chartTable } from '../chart-table.js'
import { hotspotList } from '../hotspots.js'

import { requiredElement, clear, button, input, controls } from '../element.js'
import {
  keys as dimensionKeys,
  defaults,
  bucket,
  type Commit,
  type Report,
  type RangeBuckets,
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

type Filter = (dimension: string, label: string) => void
type Table = ReturnType<typeof chartTable>
type Summary = ReturnType<typeof selectionSummary>
/**
 * Create one scalable chart in a known container.
 * @param selector - Target plot id.
 * @returns Initialized ECharts instance.
 * @throws If the plot host is missing.
 */
function plot(selector: string) {
  return init(requiredElement(selector), undefined, { renderer: 'svg' })
}
/**
 * Bind chart selections and resize handling once per dashboard.
 * @param filter - Select one dimension label.
 * @returns A chart handle per metric.
 * @throws When a chart host is missing.
 */
function chartsFor(filter: Filter) {
  const charts = {
    filesChart: plot('#files'),
    linesChart: plot('#lines'),
    complexityChart: plot('#complexity'),
    timeline: plot('#chart'),
    diff: plot('#diff'),
  }
  const observer = new ResizeObserver(() => {
    for (const chart of Object.values(charts)) chart.resize()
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
  selectBar(charts.filesChart, 'Files')
  selectBar(charts.linesChart, 'Lines')
  selectBar(charts.timeline, 'Month')
  selectBar(charts.complexityChart, 'Commit')

  return charts
}
/**
 * Link accessible table selections to the same action as the chart.
 * @param id - Chart host identifier.
 * @param key - Dimension label.
 * @param headings - Display columns.
 * @param select - Select a specific label.
 * @returns Table updater.
 * @throws When an expected control is absent.
 */
function tableFor(
  id: string,
  key: string,
  headings: string[],
  select: (value: string) => void,
) {
  return chartTable(
    {
      toggle: button(`#${id}-toggle`),
      tableArea: requiredElement(`#${id}-data`),
      plot: requiredElement(`#${id}`),
    },
    key,
    headings,
    select,
  )
}
/**
 * Initialize accessible equivalents of each plot.
 * @param filter - Change a filter.
 * @param openDiff - Open a specific revision.
 * @returns A table updater per metric.
 * @throws For missing table controls.
 */
function tablesFor(filter: Filter, openDiff: (id: string) => void) {
  return {
    Diff: tableFor(
      'diff',
      'Line changes',
      ['Commit', 'Date', 'Author', 'Summary', 'Files', 'Added', 'Deleted'],
      openDiff,
    ),
    Files: tableFor(
      'files',
      'Files',
      ['Files', 'Commits', 'Share'],
      filter.bind(undefined, 'Files'),
    ),
    Lines: tableFor(
      'lines',
      'Lines',
      ['Lines', 'Commits', 'Share'],
      filter.bind(undefined, 'Lines'),
    ),
    Month: tableFor(
      'chart',
      'Month',
      ['Month', 'All', 'Flagged'],
      filter.bind(undefined, 'Month'),
    ),
    Commit: tableFor(
      'complexity',
      'Commit',
      ['Commit', 'Date', 'Complexity change'],
      filter.bind(undefined, 'Commit'),
    ),
  }
}
/**
 * Keep zoomed diff totals synchronized with the active page only.
 * @param diff - Line volume plot.
 * @param update - Accessible data table.
 * @param openDiff - Open a selected revision.
 * @returns Diff chart renderer.
 * @throws For missing chart controls.
 */
function diffRenderer(
  diff: Charts.ECharts,
  update: Table,
  openDiff: (id: string) => void,
) {
  const diffCounts = requiredElement('#diff-summary')
  let diffPage: Commit[] = []
  diff.on('datazoom', () => {
    diffSummary(diffCounts, plotted(diffPage, diff.getOption().dataZoom))
  })
  diff.on('click', (params) => {
    if (params.componentType === 'series') openDiff(params.name)
  })

  return (diffs: Commit[]) => {
    paginate(
      requiredElement('#diff-pages'),
      chronologicalOrder(diffs),
      'diffs',
      { size: 100, recent: true },
      (commits) => {
        const { table, delta } = diffTimeline(commits)
        diffPage = commits
        diffSummary(diffCounts, plotted(commits, undefined))
        update(table)
        diff.setOption(delta, true)
      },
    )
  }
}
/**
 * Count the eligible changes that fall in each size range.
 * @param diffs - Eligible changes.
 * @param dimension - Measured file or line count.
 * @param ranges - Configured thresholds.
 * @returns Number of changes by range label.
 */
function rangeTotals(
  diffs: Commit[],
  dimension: 'Files' | 'Lines',
  ranges: RangeBuckets,
) {
  const totals = new Map<string, number>()
  for (const group of diffs.flatMap((c) => dimensionKeys(c, dimension, ranges)))
    totals.set(group, (totals.get(group) ?? 0) + 1)
  return totals
}
/**
 * Synchronize the file or line distribution and accessible data.
 * @param view - Chart and matching table.
 * @param dimension - Measured file or line count.
 * @param ranges - Configured thresholds.
 * @param diffs - Eligible changes.
 * @throws For missing plot hosts or unsupported dimensions.
 */
function distribution(
  view: { chart: Charts.ECharts; table: Table },
  dimension: 'Files' | 'Lines',
  ranges: RangeBuckets,
  diffs: Commit[],
) {
  const files = dimension === 'Files'
  const bounds = files ? ranges.files : ranges.lines
  requiredElement('#' + dimension.toLowerCase()).style.minHeight =
    String((bounds.length + 1) * 29) + 'px'
  const labels = [...bounds, Infinity].map((n) => bucket(n, bounds))
  const totals = rangeTotals(diffs, dimension, ranges)
  const data = rangeRows(labels, totals, diffs.length)
  view.table(data.rows)
  view.chart.setOption(
    rangeOptions(data, files ? colors.positive : colors.cobalt),
  )
}
/**
 * Bind month totals to a bounded chart and table.
 * @param timeline - Monthly activity chart.
 * @param table - Table updater.
 * @param months - Selection totals keyed by author month.
 * @throws For a missing chart page control.
 */
function monthly(
  timeline: Charts.ECharts,
  table: Table,
  months: ReadonlyMap<string, GroupCounts>,
) {
  const ordered = [...months.entries()].sort(([a], [b]) => a.localeCompare(b))
  paginate(
    requiredElement('#chart-pages'),
    ordered,
    'months',
    { size: 120, recent: true },
    (monthsPage) => {
      table(
        monthsPage.map(([month, stats]) => [
          month,
          fmt(stats.total),
          fmt(stats.flags),
        ]),
      )

      timeline.setOption(monthlyOptions(monthsPage), true)
    },
  )
}
/**
 * Bind the selected complexity page to its table and plot.
 * @param chart - Complexity plot.
 * @param table - Table updater.
 * @param diffs - Eligible revisions.
 * @throws For a missing complexity control.
 */
function complexity(chart: Charts.ECharts, table: Table, diffs: Commit[]) {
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
      table(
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

      chart.setOption(complexityOptions(commits), true)
    },
  )
}
/**
 * Coordinate the plots over a single eligible revision list.
 * @param filter - Filter by a dimension.
 * @param openDiff - Open a specific revision.
 * @param ranges - Active bucket boundaries.
 * @returns An updater for the current history selection.
 * @throws For a missing chart control.
 */
function chartRenderer(
  filter: Filter,
  openDiff: (id: string) => void,
  ranges: RangeBuckets,
) {
  const charts = chartsFor(filter)
  const tables = tablesFor(filter, openDiff)
  const lines = diffRenderer(charts.diff, tables.Diff, openDiff)
  return (rows: Commit[], summary: Summary) => {
    const diffs = rows.filter((c) => !c.diffUnavailable)
    distribution(
      { chart: charts.filesChart, table: tables.Files },
      'Files',
      ranges,
      diffs,
    )
    distribution(
      { chart: charts.linesChart, table: tables.Lines },
      'Lines',
      ranges,
      diffs,
    )
    monthly(charts.timeline, tables.Month, summary.months)
    lines(diffs)
    complexity(charts.complexityChart, tables.Commit, diffs)
  }
}
/**
 * Connect the active grouping to the hotspot list.
 * @param filter - Filter on the selected group.
 * @returns Hotspot renderer.
 * @throws When list controls are missing.
 */
function hotspots(filter: Filter) {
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

  return groupRows
}
/**
 * Reuse report indexes while refreshing selection-specific contributions.
 * @param data - Repository snapshot.
 * @param find - Open a revision.
 * @param filter - Select an author.
 * @returns A contribution renderer for the active selection.
 * @throws If the contributor region is missing.
 */
function contributors(
  data: Report,
  find: (id: string) => void,
  filter: Filter,
) {
  const compare = contributionPanel(
    requiredElement('#contributions'),
    data,
    find,
  )

  return (rows: Commit[], authors: Set<string>) => {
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

  const { dim } = controls()
  const groupRows = hotspots(filter)
  const drawCharts = chartRenderer(filter, openDiff, ranges)
  const people = contributors(data, find, filter)
  return (rows: Commit[]) => {
    const summary = selectionSummary(
      rows,
      (c) => dimensionKeys(c, dim.value, ranges),
      ['Folder', 'Area', 'File', 'Project', 'Language'].includes(dim.value),
    )
    const { authors, groups } = summary

    drawMetrics(requiredElement('#metrics'), summary, rows.length, browseFiles)

    drawCharts(rows, summary)
    requiredElement('#authorHeading').textContent =
      'Code changes over time' +
      (authors.size === 1 ? ' · ' + String(rows[0]?.name) : '')

    groupRows([...groups])
    people(rows, authors)
  }
}
