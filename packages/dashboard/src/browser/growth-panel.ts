/** @file Bind the followed concern's trajectory to its headline, table and the shared story period. */
import type { ConcernKey, ConcernTotal } from '@commit-fit/reporting'
import { init, use } from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import {
  AriaComponent,
  GridComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { chartTable } from './chart-table.js'
import { concernCopy } from './concerns.js'
import { button, requiredElement } from './element.js'
import { growthOptions, growthRows, growthSummary } from './growth-chart.js'

use([
  BarChart,
  LineChart,
  AriaComponent,
  GridComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
  SVGRenderer,
])

type Select = (index: number, reveal: boolean) => void

/** Keep the trajectory chart, its headline and its table on the same totals. */
class GrowthPanel {
  private readonly plot = requiredElement('#growth-plot')
  private readonly chart = init(this.plot, undefined, { renderer: 'svg' })
  private readonly peakButton = button('#growth-peak')
  private readonly table: ReturnType<typeof chartTable>
  private totals: readonly ConcernTotal[] = []
  private key: ConcernKey = 'complexity'
  private selected = -1
  private peak = -1

  /**
   * Bind chart, table and headline actions once.
   * @param select - Move the story to a period, optionally bringing the map into view.
   */
  constructor(private readonly select: Select) {
    this.table = chartTable(
      {
        toggle: button('#growth-toggle'),
        tableArea: requiredElement('#growth-data'),
        plot: this.plot,
      },
      'Concern over time',
      ['Period', 'So far', 'Added', 'Removed', 'Measured level', 'Commits'],
      (date) => {
        this.choose(date)
      },
    )
    new ResizeObserver(() => {
      this.chart.resize()
    }).observe(this.plot)
    this.chart.on('click', (params) => {
      this.choose(params.name)
    })
    this.peakButton.onclick = () => {
      this.select(this.peak, true)
    }
  }

  /**
   * Resolve a period label from the chart or table and publish its position.
   * @param date - Period label.
   */
  private choose(date: string) {
    const index = this.totals.findIndex((t) => t.date === date)
    if (index >= 0) this.select(index, false)
  }

  /** Redraw the chart for the current totals and highlight. */
  private draw() {
    this.chart.setOption(
      growthOptions(this.totals, this.selected, this.key),
      true,
    )
  }

  /**
   * Replace the plotted history after the selection changes.
   * @param rows - Period totals in chronological order.
   * @param key - Concern the totals describe.
   */
  update(rows: readonly ConcernTotal[], key: ConcernKey) {
    this.totals = rows
    this.key = key
    const summary = growthSummary(rows, key)
    const title = concernCopy[key].label + ' over time'
    requiredElement('#growth-title').textContent = title
    button('#growth-toggle').setAttribute(
      'aria-label',
      (this.plot.hidden ? 'View chart' : 'View data') + ' for ' + title,
    )
    requiredElement('#growth-method').textContent =
      concernCopy[key].method +
      ' Select a point to move the codebase map to that period.'
    this.peak = summary.peak
    requiredElement('#growth-headline').textContent = summary.headline
    requiredElement('#growth-detail').textContent = summary.detail
    this.peakButton.hidden = this.peak < 0
    this.table(growthRows(rows))
    this.draw()
  }

  /**
   * Highlight the period shown by the codebase map.
   * @param index - Period position.
   */
  mark(index: number) {
    if (index === this.selected) return
    this.selected = index
    this.draw()
  }
}

/**
 * Mount the trajectory chart once and route period choices to the story.
 * @param select - Move the story to a period index, optionally bringing the map into view.
 * @returns Updaters for new totals and for the highlighted period.
 * @throws If the panel markup is missing.
 */
export function growthPanel(select: Select) {
  return new GrowthPanel(select)
}
