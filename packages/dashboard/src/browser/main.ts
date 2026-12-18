/** @file Validate embedded data and coordinate shared repository dashboard interactions. */

import { selectionSummary } from '@commit-fit/reporting'
import { timeExplorer } from './trends.js'
import { pageNavigation } from './navigation.js'
import { colors } from './palette.js'
import { showHealth } from './health.js'
import { portfolioSchema } from '@commit-fit/domain'
import { showPortfolio } from './portfolio.js'
import { jump, rolePicker } from './personas.js'
import { explorer } from './explorer.js'
import { contributorHistory } from './contributor-history.js'
import {
  el,
  requiredElement,
  clear,
  controls,
  button,
  input,
} from './element.js'
import { diffTimeline } from './diff-timeline.js'
import { brief, projects } from './brief.js'
import { changeLog } from './change-log.js'
import { scope } from './scope.js'
import { chartTable } from './chart-table.js'
import { hotspotList } from './hotspots.js'
import { showActivity } from './activity-banner.js'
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
import { reportSchema, type Report, type Commit } from '@commit-fit/domain'
import {
  keys as dimensionKeys,
  defaults,
  bucket,
  matchesSearch,
} from '@commit-fit/domain'

use([
  BarChart,
  AriaComponent,
  DataZoomComponent,
  GridComponent,
  TooltipComponent,
  SVGRenderer,
])
const source = document.getElementById('report')
if (!source?.textContent) throw Error('Missing report')
const payload: unknown = JSON.parse(source.textContent)
const portfolio = portfolioSchema.safeParse(payload)
source.remove()
if (portfolio.success) {
  const root = document.querySelector('main')
  const role = document.querySelector('#persona')
  if (!root || !(role instanceof HTMLSelectElement))
    throw Error('Missing portfolio controls')
  document.title = 'Repository portfolio · Commit Fit'
  document.querySelector('nav')?.remove()
  document.querySelector('header')?.classList.add('portfolio-header')
  root.replaceChildren()
  const heading = el(root, 'div', undefined, 'heading')
  el(heading, 'h1', 'Repository portfolio')
  el(heading, 'label', 'View as', 'inline persona').append(role)
  el(heading, 'small', portfolio.data.generated.slice(0, 10))
  showPortfolio(root, role, portfolio.data)
} else render(reportSchema.parse(payload))
const bar = document.querySelector('header .top')
const content = document.querySelector('main')
if (bar instanceof HTMLElement && content) pageNavigation(bar, content)

/**
 * Bind report filters, navigation, charts and change details to one selection.
 * @param data - Validated repository report.
 * @throws If a required report control is absent or malformed.
 */
function render(data: Report) {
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
  const { search, type, status, tag, dim } = controls()
  const areaSearch = input('#findArea')
  const groupRows = hotspotList(
    requiredElement('#areas'),
    requiredElement('#areaCount'),
    button('#prevAreas'),
    button('#nextAreas'),
    areaSearch,
    input('#expandPaths'),
    (value) => {
      filter(dim.value, value)
    },
  )
  showActivity(requiredElement('#recency'), data)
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
  /**
   * Show an explicit plus sign for increases.
   * @param n - Signed change.
   * @returns Localized signed display value.
   */
  const signed = (n: number) => (n > 0 ? '+' + fmt(n) : fmt(n))
  const drawLog = changeLog(
    requiredElement('#log'),
    button('#more'),
    data.evidence ?? [],
    signed,
  )
  requiredElement('#repo').textContent =
    data.repo + ' / ' + data.head.slice(0, 9)
  requiredElement('#provider').textContent =
    data.provider + ' · ' + data.generated.slice(0, 10)
  for (const t of ['All types', ...new Set(data.commits.map((c) => c.type))])
    el(type, 'option', t)
  for (const label of [
    ...new Set(data.commits.flatMap((c) => keys(c, 'Tag'))),
  ].sort())
    el(tag, 'option', label)
  /**
   * Reveal a specific revision in the change log.
   * @param id - Commit ID.
   */
  const openDiff = (id: string) => {
    drill('Commit ' + id.slice(0, 9), [id])
  }
  diff.on('click', (params) => {
    if (params.componentType === 'series') openDiff(params.name)
  })
  const tables = {
    Diff: chartTable(
      button('#diff-toggle'),
      requiredElement('#diff-data'),
      requiredElement('#diff'),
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
      button('#' + id + '-toggle'),
      requiredElement('#' + id + '-data'),
      requiredElement('#' + id),
      key,
      headings,
      (value) => {
        filter(key, value)
      },
    )
  }
  const filters = new Map<string, string>()
  let focus: { label: string; ids: Set<string> } | undefined
  /**
   * Restrict the change log to a labeled selection.
   * @param label - Selection label.
   * @param ids - Matching revision IDs.
   */
  function drill(label: string, ids: string[]) {
    focus = { label, ids: new Set(ids) }
    location.hash = '#changes'
  }
  const history = scope(requiredElement('#scope'), data, update)
  const extra = requiredElement('#scope')
  const advanced = button('#advanced')
  for (const name of ['#author', '#period', '#after']) {
    const label = requiredElement(name).closest('label')
    if (label) advanced.before(label)
  }
  advanced.onclick = () => {
    extra.hidden = !extra.hidden
    advanced.setAttribute('aria-expanded', String(!extra.hidden))
  }
  const selector = requiredElement('#persona')
  if (!(selector instanceof HTMLSelectElement))
    throw Error('Missing role selector')
  const persona = selector
  const roles = rolePicker(persona, data.reporting?.views)
  if (data.portfolioMember) {
    const link = el(requiredElement('nav'), 'a', '← Portfolio')
    link.className = 'portfolio-back'
    link.href = '../../index.html'
    requiredElement('nav').prepend(link)
  }
  persona.onchange = () => {
    location.hash = persona.value || '#overview'
  }
  for (const [name, id] of [
    ['Activity map', 'exploreHome'],
    ['Timeline', 'historyCard'],
    ['Commit sizes', 'distributions'],
    ['Complexity', 'complexity-summary'],
    ['Hotspots', 'hotspots'],
    ['Contributors', 'contributors'],
  ] as const) {
    el(requiredElement('#jump'), 'button', name, 'link').onclick = () => {
      jump(requiredElement('#' + id))
    }
  }
  const map = explorer(data, drill)
  const trends = timeExplorer(requiredElement('#trends'), drill)
  showHealth(requiredElement('#health'), data, (id) => {
    reset()
    openDiff(id)
  })
  const drawReport = brief(
    requiredElement('#reports'),
    data,
    (entry) => {
      drill(entry.label, entry.ids)
    },
    (index) => {
      persona.selectedIndex = index + 1
      window.history.replaceState(null, '', persona.value)
      update()
    },
  )
  projects(requiredElement('#projects'), data, (project) => {
    reset()
    filters.set('Project', project)
    location.hash = '#overview'
  })
  /**
   * Apply a dimension selection and refresh dependent views.
   * @param k - Dimension.
   * @param v - Selected label.
   */
  function filter(k: string, v: string) {
    filters.set(k, v)
    areaSearch.value = ''
    update()
    requiredElement('#viewLog').focus()
  }
  /**
   * Restore the default filters and paging state.
   */
  function reset() {
    filters.clear()
    focus = undefined
    history.reset()
    search.value = ''
    areaSearch.value = ''
    type.selectedIndex = status.selectedIndex = tag.selectedIndex = 0
    update()
  }
  requiredElement('#reset').onclick = reset
  for (const control of [search, type, status, tag]) control.oninput = update
  dim.oninput = () => {
    areaSearch.value = ''
    update()
  }
  /**
   * Show the overview or the dedicated change log for the current URL fragment.
   */
  function route() {
    const changes = location.hash === '#changes'
    const inventory = location.hash === '#projects'
    if (!changes) focus = undefined
    const page =
      location.hash === '#trends'
        ? 'trends'
        : location.hash === '#health'
          ? 'health'
          : changes
            ? 'changes'
            : inventory
              ? 'projects'
              : location.hash === '#reports' ||
                  roles.some((r) => r.hash === location.hash)
                ? 'reports'
                : 'overview'
    const names = {
      trends: 'Time explorer',
      health: 'Repository health',
      overview: 'Repository overview',
      changes: 'Change log',
      projects: 'Project inventory',
      reports: 'Role reports',
    }
    for (const id of Object.keys(names)) {
      requiredElement('#' + id).hidden = page !== id
      const link = requiredElement(
        id === 'overview' ? '#homeLink' : '#' + id + 'Link',
      )
      link.removeAttribute('aria-current')
      if (id === page) link.setAttribute('aria-current', 'page')
    }
    requiredElement('#recency').hidden = page !== 'overview'
    requiredElement('#viewLog').hidden = changes
    requiredElement('#history').hidden = inventory || page === 'health'
    if (page === 'reports')
      persona.selectedIndex = Math.max(
        1,
        roles.findIndex((r) => r.hash === location.hash) + 1,
      )
    if (page === 'overview') persona.selectedIndex = 0
    requiredElement('.persona').hidden =
      page === 'projects' ||
      page === 'changes' ||
      page === 'health' ||
      page === 'trends'
    const name = names[page]
    requiredElement('#title').textContent = name
    document.title = name + ' · Commit Fit'
    requiredElement('#title').focus({ preventScroll: true })
    document.documentElement.scrollTop = 0
    update()
  }
  requiredElement('.skip').onclick = (event) => {
    event.preventDefault()
    requiredElement('#content').focus()
  }
  window.addEventListener('hashchange', route)
  /**
   * Format numeric labels using the active locale.
   * @param n - Numeric value.
   * @returns Localized display text.
   */
  const fmt = (n: number) => n.toLocaleString()
  /**
   * Refresh linked charts, counts and detail lists from active filters.
   */
  function update() {
    const back = document.querySelector('.portfolio-back')
    if (back) back.setAttribute('href', '../../index.html' + persona.value)
    const chips = clear('#chips')
    for (const control of extra.querySelectorAll('select')) {
      if (control.selectedIndex <= 0) continue
      const chip = el(chips, 'button')
      const label = control.id + ' · ' + control.value
      el(chip, 'span', label)
      el(chip, 'b', '×')
      chip.setAttribute('aria-label', 'Remove ' + label + ' filter')
      chip.onclick = () => {
        control.selectedIndex = 0
        update()
        advanced.focus()
      }
    }
    for (const [k, v] of filters) {
      const chip = el(chips, 'button')
      el(chip, 'span', k + ' · ' + v)
      el(chip, 'b', '×')
      chip.setAttribute('aria-label', 'Remove ' + k + ' filter ' + v)
      chip.onclick = () => {
        filters.delete(k)
        update()
        requiredElement('#reset').focus()
      }
    }
    if (focus)
      el(chips, 'button', focus.label + ' ×').onclick = () => {
        focus = undefined
        update()
        requiredElement('#reset').focus()
      }
    const rows = history
      .rows()
      .filter(
        (c) =>
          (!focus || focus.ids.has(c.id)) &&
          matchesSearch(c, search.value) &&
          (!type.selectedIndex || type.value === c.type) &&
          (!tag.selectedIndex || keys(c, 'Tag').includes(tag.value)) &&
          (!status.selectedIndex ||
            c.findings.some(
              (f) => status.selectedIndex === 1 || f.severity === 'high',
            )) &&
          [...filters].every(([k, v]) => keys(c, k).includes(v)),
      )
    if (!requiredElement('#reports').hidden) {
      const index = persona.selectedIndex - 1
      drawReport(rows, index)
      map(
        requiredElement('#exploreRole'),
        rows.filter((c) => c.parents.length < 2),
        roles[index],
      )
      requiredElement('#reportsLink').setAttribute('href', persona.value)
    }
    if (!requiredElement('#overview').hidden)
      map(requiredElement('#exploreHome'), rows)
    if (!requiredElement('#trends').hidden) trends.update(rows)
    else trends.pause()
    requiredElement('#navCount').textContent = fmt(rows.length)
    requiredElement('#results').textContent =
      fmt(rows.length) + ' of ' + fmt(data.commits.length) + ' commits'
    const { authors, months, groups, added, deleted, files, flagged } =
      selectionSummary(rows, (c) => keys(c, dim.value))
    const metrics = clear('#metrics')
    for (const [label, n] of [
      ['Commits', rows.length],
      ['Lines changed', added + deleted],
      ['Unique files', files],
      ['Flagged commits', flagged],
    ] as const) {
      const box = el(metrics, 'article')
      el(box, 'small', label)
      el(box, 'strong', fmt(n))
      if (label === 'Lines changed')
        el(box, 'small', '+' + fmt(added) + '  /  −' + fmt(deleted))
      if (label === 'Commits')
        el(
          box,
          'small',
          fmt(authors.size) +
            (authors.size === 1 ? ' contributor' : ' contributors'),
        )
    }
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
      for (const c of rows)
        for (const group of keys(c, dimension))
          totals.set(group, (totals.get(group) ?? 0) + 1)
      const counts = labels.map((label) => totals.get(label) ?? 0)
      /**
       * Express a bucket count relative to the active selection.
       * @param n - Bucket count.
       * @returns Formatted percentage.
       */
      const percent = (n: number) =>
        String(Math.round((100 * n) / Math.max(1, rows.length))) + '%'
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
        animation: false,
      }
      chart.setOption(option, true)
    }
    distribution(filesChart, 'Files', fileBounds, colors.positive)
    distribution(linesChart, 'Lines', lineBounds, colors.cobalt)
    const ordered = [...months.entries()].sort(([a], [b]) => a.localeCompare(b))
    tables.Month(
      ordered.map(([month, stats]) => [
        month,
        fmt(stats.total),
        fmt(stats.flags),
      ]),
    )
    tables.Commit(
      rows.map((c) => [
        c.id,
        c.date.slice(0, 10),
        c.baseline
          ? 'Baseline'
          : c.complexity
            ? signed(c.complexity.delta)
            : 'Unmeasured',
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
        data: ordered.map(([month]) => month),
      },
      yAxis: { ...axis, type: 'value', minInterval: 1 },
      dataZoom:
        ordered.length > 12
          ? [
              {
                type: 'slider',
                height: 16,
                bottom: 4,
                startValue: ordered.length - 12,
                endValue: ordered.length - 1,
              },
            ]
          : [],
      series: [
        {
          name: 'Commits',
          type: 'bar',
          barMaxWidth: 38,
          color: colors.positive,
          data: ordered.map(([, stats]) => stats.total),
        },
        {
          name: 'Flagged',
          type: 'bar',
          barMaxWidth: 38,
          color: colors.warning,
          data: ordered.map(([, stats]) => stats.flags),
        },
      ],
    }
    timeline.setOption(activity, true)
    const { table, delta } = diffTimeline(rows)
    tables.Diff(table)
    requiredElement('#authorHeading').textContent =
      'Code changes over time' +
      (authors.size === 1 ? ' · ' + String(rows[0]?.name) : '')
    diff.setOption(delta, true)
    const measured = rows.filter((c) => c.complexity && !c.baseline)
    requiredElement('#complexity-summary').textContent =
      fmt(measured.length) +
      ' of ' +
      fmt(rows.length) +
      ' compared · Excludes baselines. Above zero means more branches.'
    const trend: Charts.EChartsOption = {
      tooltip,
      aria: { enabled: true },
      animation: false,
      grid: { left: 55, right: 25, top: 24, bottom: 65 },
      xAxis: {
        ...axis,
        type: 'category',
        data: rows.map((c) => c.id),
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
          startValue: Math.max(0, rows.length - 40),
          bottom: 3,
        },
      ],
      series: [
        {
          type: 'bar',
          name: 'Complexity change',
          barMaxWidth: 32,
          data: rows.map((c) =>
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
    groupRows([...groups])
    contributorHistory(
      clear('#people'),
      data.profiles,
      authors,
      (author) => {
        filter('Author', author)
      },
      (id) => {
        reset()
        search.value = id
        update()
        location.hash = '#changes'
      },
    )
    drawLog(rows, Boolean(focus))
  }
  route()
}
