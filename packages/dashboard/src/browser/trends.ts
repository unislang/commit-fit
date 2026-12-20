/** @file Coordinate playback, calendar drill-down, quality charts and accessible time data. */

import type { Commit } from '@commit-fit/domain'
import {
  qualityMeasures,
  qualitySeries,
  previousPeriod,
  type Period,
} from '@commit-fit/reporting'
import { init, use } from 'echarts/core'
import { CandlestickChart, LineChart, ScatterChart } from 'echarts/charts'
import { CanvasRenderer } from 'echarts/renderers'
import { el } from './element.js'
import { inspectPeriod, number, type OpenCommits } from './time-inspector.js'
import { qualityOptions } from './quality-chart.js'
import { fileMap } from './file-map.js'
import { activityTrack } from './activity-track.js'

use([CandlestickChart, LineChart, ScatterChart, CanvasRenderer])
const scales = [4, 7, 10] as const
/**
 * Create a labeled selector from ordered options.
 * @param root - Parent control bar.
 * @param label - Accessible name.
 * @param options - Available options.
 * @returns Native select control.
 */
function chooser(root: HTMLElement, label: string, options: readonly string[]) {
  const select = el(el(root, 'label', label), 'select')
  for (const value of options) select.add(new Option(value))
  return select
}

/**
 * Create a time navigator with synchronized chart, table and file views.
 * @param root - Timeline section.
 * @param open - Handler for linked commit selections.
 * @returns Playback and update controls.
 */
export function timeExplorer(root: HTMLElement, open: OpenCommits) {
  const panel = el(root, 'article', undefined, 'time-explorer')
  const tools = el(panel, 'div', undefined, 'time-tools')
  const measure = chooser(tools, 'Measure', qualityMeasures)
  const scale = chooser(tools, 'Time scale', ['Year', 'Month', 'Day'])
  scale.selectedIndex = 1
  const rolling = chooser(tools, 'Rolling periods', ['3', '6', '12'])
  const broader = el(tools, 'button', 'All dates')
  const row = el(panel, 'div', undefined, 'row time-heading')
  const heading = el(row, 'h2')
  const modes = el(row, 'div', undefined, 'time-modes')
  modes.setAttribute('role', 'group')
  modes.setAttribute('aria-label', 'Time explorer view')
  const trend = el(modes, 'button', 'Trend')
  const files = el(modes, 'button', 'File map')
  const data = el(modes, 'button', 'Data table')
  let active = trend
  const snapshot = el(panel, 'div', undefined, 'time-snapshot')
  const help = el(panel, 'details', undefined, 'reading-guide')
  el(help, 'summary', 'How to read this view')
  const note = el(help, 'small')
  const frame = el(panel, 'div', undefined, 'time-frame')
  const chartArea = el(frame, 'div', undefined, 'time-chart')
  const plot = el(chartArea, 'div', undefined, 'quality-plot')
  plot.id = 'quality-plot'
  const legend = el(chartArea, 'div', undefined, 'quality-key')
  const map = fileMap(frame, open, pause)
  const tableArea = el(frame, 'div', undefined, 'inventory-table')
  tableArea.hidden = true
  tableArea.tabIndex = 0
  tableArea.setAttribute('role', 'region')
  tableArea.setAttribute('aria-label', 'Quality measurements')
  const detail = el(frame, 'div', undefined, 'time-readout')
  const numbers = el(detail, 'div')
  numbers.setAttribute('role', 'status')
  const closer = el(detail, 'button', 'Zoom in')
  const affected = el(detail, 'button', 'Open signals')
  const controls = el(panel, 'div', undefined, 'time-controls')
  const play = el(controls, 'button', 'Play')
  const previous = el(controls, 'button', '←')
  previous.setAttribute('aria-label', 'Previous period')
  const track = activityTrack(controls)
  const { slider } = track
  const next = el(controls, 'button', '→')
  next.setAttribute('aria-label', 'Next period')
  const period = el(controls, 'select')
  const windowLabel = el(panel, 'small', undefined, 'time-window')
  panel.insertBefore(windowLabel, frame)
  period.setAttribute('aria-label', 'Selected period')
  panel.insertBefore(controls, frame)
  const insight = el(panel, 'div', undefined, 'row time-insight')
  const tip = el(insight, 'small', undefined, 'time-tip')
  const offset = el(insight, 'button', undefined, 'link')
  panel.append(help)
  el(
    help,
    'small',
    'Only active periods are shown. Dates use UTC commit time and exclude merges. Means require consecutive measured periods. Rates are weighted by eligible commits.',
    'time-method',
  )
  const context = el(panel, 'section', undefined, 'time-context')
  let rows: Commit[] = []
  let series: Period[] = []
  const windowSize = 120
  let visible: Period[] = []
  let plotted = -1
  let start = -1
  let scope = ''
  let index = 0
  let timer: number | undefined
  let chart: ReturnType<typeof init> | undefined
  /**
   * Read the active quality measurement.
   * @returns Selected metric.
   */
  const metric = () =>
    qualityMeasures[measure.selectedIndex] ?? qualityMeasures[0]
  /**
   * Detect whether the chart should use complexity candles.
   * @returns True for the complexity view.
   */
  const complexity = () => metric() === qualityMeasures[0]
  /**
   * Stop the playback timer and restore the play control.
   */
  function pause() {
    window.clearInterval(timer)
    timer = undefined
    play.textContent = 'Play'
  }
  /**
   * Keep the period menu and table aligned to the current newest-first window.
   */
  function pageForSelection() {
    const laterPages = Math.floor((series.length - 1 - index) / windowSize)
    const limit = series.length - laterPages * windowSize
    const offset = Math.max(0, limit - windowSize)
    if (offset !== start) {
      plotted = -1
      start = offset
      visible = series.slice(start, limit)
      period.replaceChildren()
      for (const entry of visible) period.add(new Option(entry.date))
      if (!tableArea.hidden) tabulate()
      windowLabel.hidden = series.length <= windowSize
      windowLabel.textContent =
        'Periods ' +
        number(start + 1) +
        '–' +
        number(limit) +
        ' of ' +
        number(series.length) +
        ' · Move through history to change the visible range.'
    }
  }
  /**
   * Describe the selected period in the active metric's units.
   * @param point - Current observation.
   * @param cc - Whether the measurement tracks complexity.
   */
  function readout(point: Period, cc: boolean) {
    const prior = previousPeriod(series, index)
    const suffix = cc ? '' : '%'
    /**
     * Format a measurement for the selected metric.
     * @param v - Observed value.
     * @returns Formatted value with appropriate unit.
     */
    const fmt = (v: number | null) => number(v) + (v === null ? '' : suffix)
    el(
      numbers,
      'small',
      point.date + ' · ' + (cc ? 'Closing balance' : 'Affected share'),
    )
    const change = difference(point.close, prior, cc)
    snapshot.replaceChildren()
    el(
      snapshot,
      'b',
      point.date +
        ' · ' +
        (cc ? 'Balance ' : 'Affected ') +
        (point.close === null ? 'unmeasured' : fmt(point.close)),
    )
    el(
      snapshot,
      'span',
      change === '—'
        ? 'No prior comparison'
        : change + ' vs prior ' + scale.value.toLowerCase(),
    )
    el(numbers, 'strong', fmt(point.close))
    const list = el(numbers, 'dl')
    /**
     * Append a labeled observation to the period summary.
     * @param label - Statistic label.
     * @param value - Display value.
     */
    function stat(label: string, value: string) {
      el(list, 'dt', label)
      el(list, 'dd', value)
    }
    stat('vs prior ' + scale.value.toLowerCase(), change)
    stat(rolling.value + '-period mean', fmt(point.average))
    stat('Measured', number(point.eligible) + ' / ' + number(point.rows.length))
    if (cc && point.eligible) {
      stat('Open', number(point.open))
      stat('Low – high', number(point.low) + ' – ' + number(point.high))
      stat(
        'Increases / decreases',
        '+' + number(point.increases) + ' / −' + number(point.decreases),
      )
    }
  }
  /**
   * Explain the magnitude of changes behind the closing balance or affected share.
   * @param point - Selected period.
   * @param cc - Whether the measurement tracks complexity.
   */
  function describeMovement(point: Period, cc: boolean) {
    tip.textContent = !point.eligible
      ? 'No eligible changes in this period. Missing measurements are shown as gaps.'
      : cc
        ? 'Net change ' +
          number(point.increases - point.decreases) +
          ' · Total movement ' +
          number(point.increases + point.decreases) +
          ' (+' +
          number(point.increases) +
          ' / −' +
          number(point.decreases) +
          ')'
        : String(point.selected.length) +
          ' affected commits out of ' +
          String(point.eligible) +
          ' measured. Differences are in percentage points.'
  }
  /**
   * Update just the active visualization.
   * @param point - Selected period.
   * @param localIndex - Offset within the visible time window.
   * @param cc - Whether the measurement tracks complexity.
   */
  function displayPeriod(point: Period, localIndex: number, cc: boolean) {
    if (!map.root.hidden) map.update(point.rows)
    else if (!chartArea.hidden) {
      const options = qualityOptions(
        visible,
        cc,
        Number(rolling.value),
        { index: localIndex, previous: plotted },
        scale.value.toLowerCase(),
      )
      chart?.setOption(options, { notMerge: !options.animation })
      plotted = localIndex
    } else highlightPeriod(localIndex)
  }
  /**
   * Move the selected table row into view and synchronize native button state.
   * @param localIndex - Position inside the bounded table window.
   */
  function highlightPeriod(localIndex: number) {
    tableArea
      .querySelector('[aria-pressed="true"]')
      ?.setAttribute('aria-pressed', 'false')
    const selected = tableArea.querySelector('tbody')?.rows[localIndex]
    selected?.querySelector('button')?.setAttribute('aria-pressed', 'true')
    if (selected)
      tableArea.scrollTop = selected.offsetTop - tableArea.clientHeight / 2
  }
  /**
   * Move all time-dependent views to the selected period.
   * @param at - Requested period index.
   */
  function show(at: number) {
    index = at
    const point = series[index]
    numbers.replaceChildren()
    snapshot.hidden = help.hidden = context.hidden = !point
    controls.hidden = frame.hidden = !point
    if (!point) return
    track.show(index, point)
    pageForSelection()
    const localIndex = index - start
    period.selectedIndex = localIndex
    previous.disabled = index === 0
    next.disabled = index === series.length - 1
    play.disabled = series.length < 2
    const cc = complexity()
    readout(point, cc)
    closer.hidden = scale.selectedIndex === 2
    closer.textContent =
      scale.selectedIndex === 0 ? 'Explore months' : 'Explore days'
    affected.disabled = !point.selected.length
    affected.textContent =
      'Open matching commits (' + String(point.selected.length) + ')'
    affected.onclick = () => {
      pause()
      open(
        point.date + ' · ' + metric(),
        point.selected.map((c) => c.id),
      )
    }
    describeMovement(point, cc)
    inspectPeriod(context, point, metric(), open)
    displayPeriod(point, localIndex, cc)
  }
  /**
   * Rebuild the equivalent time series table.
   */
  function tabulate() {
    tableArea.replaceChildren()
    const table = el(tableArea, 'table')
    const header = table.createTHead().insertRow()
    const cc = complexity()
    for (const label of [
      scale.value,
      'Commits',
      'Measured',
      ...(cc
        ? ['Open', 'Low', 'High', 'Close', 'Net']
        : ['Affected', 'Rate %']),
      'Mean',
    ])
      el(header, 'th', label).scope = 'col'
    const body = table.createTBody()
    for (const [i, p] of visible.entries()) {
      const tr = body.insertRow()
      const button = el(tr.insertCell(), 'button', p.date, 'link')
      button.setAttribute('aria-pressed', 'false')
      button.onclick = () => {
        pause()
        show(start + i)
      }
      const stats = cc
        ? [p.open, p.low, p.high, p.close, p.increases - p.decreases]
        : [p.selected.length, p.close]
      for (const n of [
        p.rows.length,
        p.eligible,
        ...stats.map((n) => (p.eligible ? n : null)),
        p.average,
      ])
        tr.insertCell().textContent = number(n)
    }
  }
  /**
   * Render the active mode, measurement guidance, legend and reversal shortcut.
   * @param cc - Whether to display the candle legend and offset control.
   */
  function describeView(cc: boolean) {
    for (const button of [trend, files, data])
      button.setAttribute('aria-pressed', String(active === button))
    chartArea.hidden = active !== trend
    tableArea.hidden = active !== data
    map.root.hidden = active !== files
    note.textContent =
      active === files
        ? 'Select a folder to explore it or a file to open its commits. Tile area shows lines added plus deleted on this page, with a minimum weight of one.'
        : cc
          ? 'Cumulative measured changes from zero across the filtered history. Each candle spans the low and high. Its body connects open and close.'
          : metric() === 'DIFF defect signals'
            ? 'Suspected behavior errors identified by model DIFF reviews, including partial reviews. These require verification.'
            : metric() === 'Review findings'
              ? 'Share of commits with at least one rule or model finding. Each commit counts once.'
              : 'Share of commits classified as fix, regression, defect or revert.'
    legend.replaceChildren()
    if (cc) {
      el(legend, 'span', 'Increase', 'key-up')
      el(legend, 'span', 'Decrease', 'key-down')
    }
    el(legend, 'span', cc ? 'Close' : 'Rate', 'key-line')
    el(legend, 'span', rolling.value + '-period mean', 'key-mean')
    tip.textContent = ''
    linkReversal(cc)
  }
  /**
   * Link the largest observed reversal in the filtered history to its period.
   * @param cc - Whether reversal measurements apply.
   */
  function linkReversal(cc: boolean) {
    const peak = series.reduce<Period | undefined>(
      (best, p) => (p.reversal > (best?.reversal ?? 0) ? p : best),
      undefined,
    )
    offset.hidden = !cc || !peak
    if (peak) {
      offset.textContent =
        'Largest offset · ' + peak.date + ' (' + number(peak.reversal) + ')'
      offset.onclick = () => {
        pause()
        show(series.indexOf(peak))
      }
    }
  }
  /**
   * Recompute the series while preserving a preferred calendar selection.
   * @param date - Optional date to keep in view.
   * @param reuse - Keep the existing measurements when only the display mode changes.
   */
  function draw(date?: string, reuse = false) {
    pause()
    if (!reuse)
      series = qualitySeries(
        rows,
        metric(),
        Number(rolling.value),
        scales[scale.selectedIndex],
        scope,
      )
    start = -1
    visible = []
    windowLabel.hidden = true
    tableArea.replaceChildren()
    period.replaceChildren()
    track.draw(series)
    broader.disabled = !scope
    const cc = complexity()
    modes.hidden = !series.length
    heading.classList.toggle('empty-state', !series.length)
    heading.textContent = series.length
      ? metric() + ' · ' + (scope || 'All dates')
      : 'No dated non-merge commits in this selection. Broaden the period or clear history filters.'
    describeView(cc)
    const saved = series.findLastIndex(
      (p) => date?.startsWith(p.date) || (date && p.date.startsWith(date)),
    )
    show(saved < 0 ? series.length - 1 : saved)
  }
  /**
   * Restore the initial calendar scope and playback position.
   */
  function reset() {
    scope = ''
    draw()
  }
  scale.onchange = broader.onclick = () => {
    scope = ''
    draw(period.value)
  }
  closer.onclick = () => {
    scope = period.value
    scale.selectedIndex++
    draw()
    period.focus()
  }
  for (const button of [trend, files, data])
    button.onclick = () => {
      active = button
      draw(period.value, true)
      if (active === trend) chart?.resize()
      // Keep the chosen mode and its chart together below the sticky header.
      if (row.getBoundingClientRect().top > window.innerHeight / 2)
        row.scrollIntoView({ block: 'start' })
    }
  measure.onchange = rolling.onchange = () => {
    draw(period.value)
  }
  slider.oninput = () => {
    pause()
    show(Number(slider.value))
  }
  period.onchange = () => {
    pause()
    show(start + period.selectedIndex)
  }
  previous.onclick = () => {
    pause()
    show(index - 1)
  }
  next.onclick = () => {
    pause()
    show(index + 1)
  }
  play.onclick = () => {
    if (timer !== undefined) {
      pause()
      return
    }
    if (next.disabled) show(0)
    play.textContent = 'Pause'
    timer = window.setInterval(() => {
      show(index + 1)
      if (next.disabled) pause()
    }, 1500)
  }
  return {
    pause,
    /**
     * Replace the active history after a dashboard filter change.
     * @param items - Filtered commits.
     */
    update(items: Commit[]) {
      if (!chart) {
        chart = init(plot, undefined, { renderer: 'canvas' })
        chart.on('click', (p) => {
          const at = visible.findIndex((item) => item.date === p.name)
          if (at >= 0) {
            pause()
            show(start + at)
          }
        })
        new ResizeObserver(() => chart?.resize()).observe(plot)
      }
      const changed =
        items.length !== rows.length ||
        items.some((item, i) => item !== rows[i])
      rows = items
      if (changed) reset()
      else draw(period.value, true)
    },
  }
}
/**
 * Describe a change from a comparable period in score or percentage points.
 * @param current - Closing measurement for the selected period.
 * @param prior - Measurement for its calendar predecessor.
 * @param cc - Whether the values are complexity scores.
 * @returns A signed difference or a missing-data marker.
 */
function difference(current: number | null, prior: number | null, cc: boolean) {
  if (current === null || prior === null) return '—'
  const diff = current - prior
  return (diff > 0 ? '+' : '') + number(diff) + (cc ? '' : ' pp')
}
