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
import { timeView } from './time-view.js'
import { inspectPeriod, number, type OpenCommits } from './time-inspector.js'
import { qualityOptions } from './quality-chart.js'
import { describeMovement, readout, periodTable } from './time-summary.js'
import {
  highlightRow,
  legend,
  peakReversal,
  savedIndex,
  viewHeading,
  viewNote,
  windowCaption,
} from './trend-view.js'

use([CandlestickChart, LineChart, ScatterChart, CanvasRenderer])
const scales = [4, 7, 10] as const

/** Coordinate selected dates and bounded pages for one report. */
class Timeline {
  private readonly ui: ReturnType<typeof timeView>
  private active: HTMLButtonElement
  private rows: Commit[] = []
  private series: Period[] = []
  private readonly windowSize = 120
  private visible: Period[] = []
  private plotted = -1
  private start = -1
  private scope = ''
  private index = 0
  private timer: number | undefined
  private chart: ReturnType<typeof init> | undefined

  /**
   * Bind a report's controls once.
   * @param root - Timeline section.
   * @param open - Open a set of revisions.
   */
  constructor(
    root: HTMLElement,
    private readonly open: OpenCommits,
  ) {
    this.ui = timeView(root, open, () => {
      this.pause()
    })
    this.active = this.ui.trend
    this.configure()
    this.transport()
  }
  /**
   * Read the active quality measurement.
   * @returns Selected metric.
   */
  private metric() {
    return qualityMeasures[this.ui.measure.selectedIndex] ?? qualityMeasures[0]
  }
  /**
   * Detect whether the chart should use complexity candles.
   * @returns True for the complexity view.
   */
  private complexity() {
    return this.metric() === qualityMeasures[0]
  }

  /**
   * Stop the playback timer and restore the play control.
   */
  pause() {
    window.clearInterval(this.timer)
    this.timer = undefined
    this.ui.play.textContent = 'Play'
  }
  /**
   * Keep the period menu and table aligned to the current newest-first window.
   */
  private pageForSelection() {
    const laterPages = Math.floor(
      (this.series.length - 1 - this.index) / this.windowSize,
    )
    const limit = this.series.length - laterPages * this.windowSize
    const beginning = Math.max(0, limit - this.windowSize)
    if (beginning !== this.start) this.turnPage(beginning, limit)
  }
  /**
   * Replace the visible window with another page of the series.
   * @param beginning - Index of the first period on the page.
   * @param limit - Exclusive index after the last period on the page.
   */
  private turnPage(beginning: number, limit: number) {
    this.plotted = -1
    this.start = beginning
    this.visible = this.series.slice(this.start, limit)
    this.ui.period.replaceChildren()
    for (const entry of this.visible) this.ui.period.add(new Option(entry.date))
    if (!this.ui.tableArea.hidden) this.tabulate()
    this.ui.windowLabel.hidden = this.series.length <= this.windowSize
    this.ui.windowLabel.textContent = windowCaption(
      this.start,
      limit,
      this.series.length,
    )
  }
  /**
   * Update just the active visualization.
   * @param point - Selected period.
   * @param localIndex - Offset within the visible time window.
   * @param cc - Whether the measurement tracks complexity.
   */
  private displayPeriod(point: Period, localIndex: number, cc: boolean) {
    if (!this.ui.map.root.hidden) this.ui.map.update(point.rows)
    else if (!this.ui.chartArea.hidden) this.plot(localIndex, cc)
    else highlightRow(this.ui.tableArea, localIndex)
  }
  /**
   * Redraw the quality chart around the selected period.
   * @param localIndex - Offset within the visible time window.
   * @param cc - Whether the measurement tracks complexity.
   */
  private plot(localIndex: number, cc: boolean) {
    const options = qualityOptions(
      this.visible,
      cc,
      Number(this.ui.rolling.value),
      { index: localIndex, previous: this.plotted },
      this.ui.scale.value.toLowerCase(),
    )
    this.chart?.setOption(options, { notMerge: !options.animation })
    this.plotted = localIndex
  }
  /**
   * Move all time-dependent views to the selected period.
   * @param at - Requested period index.
   */
  private show(at: number) {
    this.index = at
    const point = this.series[this.index]
    this.ui.numbers.replaceChildren()
    this.ui.snapshot.hidden =
      this.ui.help.hidden =
      this.ui.context.hidden =
        !point
    this.ui.controls.hidden = this.ui.frame.hidden = !point
    if (!point) return
    this.ui.track.show(this.index, point)
    this.pageForSelection()
    const localIndex = this.index - this.start
    this.ui.period.selectedIndex = localIndex
    this.ui.previous.disabled = this.index === 0
    this.ui.next.disabled = this.index === this.series.length - 1
    this.ui.play.disabled = this.series.length < 2
    const cc = this.complexity()
    readout(
      {
        numbers: this.ui.numbers,
        snapshot: this.ui.snapshot,
        scale: this.ui.scale.value,
        rolling: this.ui.rolling.value,
      },
      point,
      cc,
      previousPeriod(this.series, this.index),
    )
    this.linkChanges(point)
    describeMovement(this.ui.tip, point, cc)
    inspectPeriod(this.ui.context, point, this.metric(), this.open)
    this.displayPeriod(point, localIndex, cc)
  }
  /**
   * Rebuild the equivalent time series table.
   */
  private tabulate() {
    periodTable(
      this.ui.tableArea,
      this.visible,
      this.ui.scale.value,
      this.complexity(),
      (i) => {
        this.pause()
        this.show(this.start + i)
      },
    )
  }
  /**
   * Render the active mode, measurement guidance, legend and reversal shortcut.
   * @param cc - Whether to display the candle legend and offset control.
   */
  private describeView(cc: boolean) {
    for (const button of [this.ui.trend, this.ui.files, this.ui.data])
      button.setAttribute('aria-pressed', String(this.active === button))
    this.ui.chartArea.hidden = this.active !== this.ui.trend
    this.ui.tableArea.hidden = this.active !== this.ui.data
    this.ui.map.root.hidden = this.active !== this.ui.files
    this.ui.note.textContent = viewNote(
      this.active === this.ui.files,
      this.metric(),
    )
    legend(this.ui.legend, cc, this.ui.rolling.value)
    this.ui.tip.textContent = ''
    this.linkReversal(cc)
  }
  /**
   * Link the largest observed reversal in the filtered history to its period.
   * @param cc - Whether reversal measurements apply.
   */
  private linkReversal(cc: boolean) {
    const peak = peakReversal(this.series)
    this.ui.offset.hidden = !cc || !peak
    if (peak) {
      this.ui.offset.textContent =
        'Largest offset · ' + peak.date + ' (' + number(peak.reversal) + ')'
      this.ui.offset.onclick = () => {
        this.pause()
        this.show(this.series.indexOf(peak))
      }
    }
  }
  /**
   * Recompute the series while preserving a preferred calendar selection.
   * @param date - Optional date to keep in view.
   * @param reuse - Keep the existing measurements when only the display mode changes.
   */
  private draw(date?: string, reuse?: boolean) {
    this.pause()
    if (!reuse) this.measure()
    this.start = -1
    this.visible = []
    this.ui.windowLabel.hidden = true
    this.ui.tableArea.replaceChildren()
    this.ui.period.replaceChildren()
    this.ui.track.draw(this.series)
    this.ui.broader.disabled = !this.scope
    const cc = this.complexity()
    this.ui.modes.hidden = !this.series.length
    this.ui.heading.classList.toggle('empty-state', !this.series.length)
    this.ui.heading.textContent = viewHeading(
      this.series.length,
      this.metric(),
      this.scope,
    )
    this.describeView(cc)
    this.show(savedIndex(this.series, date))
  }
  /**
   * Recompute the quality series for the active measurement and scale.
   */
  private measure() {
    this.series = qualitySeries(
      this.rows,
      this.metric(),
      Number(this.ui.rolling.value),
      scales[this.ui.scale.selectedIndex],
      this.scope,
    )
  }
  /**
   * Restore the initial calendar scope and playback position.
   */
  private reset() {
    this.scope = ''
    this.draw()
  }
  /**
   * Link the selected time bucket to its matching revisions.
   * @param point - Selected time interval.
   */
  private linkChanges(point: Period) {
    this.ui.closer.hidden = this.ui.scale.selectedIndex === 2
    this.ui.closer.textContent =
      this.ui.scale.selectedIndex === 0 ? 'Explore months' : 'Explore days'
    this.ui.affected.disabled = !point.selected.length
    this.ui.affected.textContent =
      'Open matching commits (' + String(point.selected.length) + ')'
    this.ui.affected.onclick = () => {
      this.pause()
      this.open(
        point.date + ' · ' + this.metric(),
        point.selected.map((c) => c.id),
      )
    }
  }
  /** Bind view choices and changes to the calendar scale. */
  private configure() {
    this.ui.scale.onchange = this.ui.broader.onclick = () => {
      this.scope = ''
      this.draw(this.ui.period.value)
    }
    this.ui.closer.onclick = () => {
      this.scope = this.ui.period.value
      this.ui.scale.selectedIndex++
      this.draw()
      this.ui.period.focus()
    }
    for (const button of [this.ui.trend, this.ui.files, this.ui.data])
      button.onclick = () => {
        this.choose(button)
      }
    this.ui.measure.onchange = this.ui.rolling.onchange = () => {
      this.draw(this.ui.period.value)
    }
  }
  /**
   * Switch the display mode and keep it visible.
   * @param button - Mode control that was activated.
   */
  private choose(button: HTMLButtonElement) {
    this.active = button
    this.draw(this.ui.period.value, true)
    if (this.active === this.ui.trend) this.chart?.resize()
    this.keepInView()
  }
  /** Keep the chosen mode and its chart together below the sticky header. */
  private keepInView() {
    if (this.ui.row.getBoundingClientRect().top > window.innerHeight / 2)
      this.ui.row.scrollIntoView({ block: 'start' })
  }
  /** Wire the scrubber, time selector and playback buttons. */
  private transport() {
    this.ui.slider.oninput = () => {
      this.pause()
      this.show(Number(this.ui.slider.value))
    }
    this.ui.period.onchange = () => {
      this.pause()
      this.show(this.start + this.ui.period.selectedIndex)
    }
    this.ui.previous.onclick = () => {
      this.pause()
      this.show(this.index - 1)
    }
    this.ui.next.onclick = () => {
      this.pause()
      this.show(this.index + 1)
    }
    this.ui.play.onclick = () => {
      if (this.timer !== undefined) {
        this.pause()
        return
      }
      if (this.ui.next.disabled) this.show(0)
      this.ui.play.textContent = 'Pause'
      this.timer = window.setInterval(() => {
        this.show(this.index + 1)
        if (this.ui.next.disabled) this.pause()
      }, 1500)
    }
  }
  /** Create the chart once and link its points and size to the timeline. */
  private mount() {
    if (this.chart) return
    const chart = init(this.ui.plot, undefined, { renderer: 'canvas' })
    this.chart = chart
    chart.on('click', (p) => {
      const at = this.visible.findIndex((item) => item.date === p.name)
      if (at >= 0) {
        this.pause()
        this.show(this.start + at)
      }
    })
    new ResizeObserver(() => {
      chart.resize()
    }).observe(this.ui.plot)
  }
  /**
   * Replace the active history after a dashboard filter change.
   * @param items - Filtered commits.
   */
  update(items: Commit[]) {
    this.mount()
    const changed =
      items.length !== this.rows.length ||
      items.some((item, i) => item !== this.rows[i])
    this.rows = items
    if (changed) this.reset()
    else this.draw(this.ui.period.value, true)
  }
}
/**
 * Create a time navigator with synchronized chart, table and file views.
 * @param root - Timeline section.
 * @param open - Handler for linked commit selections.
 * @returns Playback and update controls.
 */
export function timeExplorer(root: HTMLElement, open: OpenCommits) {
  const controller = new Timeline(root, open)
  return {
    pause: controller.pause.bind(controller),
    update: controller.update.bind(controller),
  }
}
