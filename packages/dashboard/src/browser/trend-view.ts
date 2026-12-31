/** @file Word and mark the active time explorer view without owning its state. */

import type { Period, QualityMeasure } from '@commit-fit/reporting'
import { el } from './element.js'
import { number } from './time-inspector.js'

const FILE_NOTE =
  'Select a folder to explore it or a file to open its commits. Tile area shows lines added plus deleted on this page, with a minimum weight of one.'
const EMPTY_HEADING =
  'No dated non-merge commits in this selection. Broaden the period or clear history filters.'
/** Guidance explaining how each measurement is charted. */
const NOTES: Readonly<Record<QualityMeasure, string>> = {
  'Cyclomatic complexity':
    'Cumulative measured changes from zero across the filtered history. Each candle spans the low and high. Its body connects open and close.',
  'DIFF defect signals':
    'Suspected behavior errors identified by model DIFF reviews, including partial reviews. These require verification.',
  'Review findings':
    'Share of commits with at least one rule or model finding. Each commit counts once.',
  'Corrective changes':
    'Share of commits classified as fix, regression, defect or revert.',
}

/**
 * Explain what the active view shows for the chosen measurement.
 * @param files - Whether the file map is the active view.
 * @param metric - Selected quality measurement.
 * @returns Guidance sentence for the view.
 */
export function viewNote(files: boolean, metric: QualityMeasure) {
  return files ? FILE_NOTE : NOTES[metric]
}

/**
 * Title the timeline with its measurement and calendar scope.
 * @param periods - Number of periods in the series.
 * @param metric - Selected quality measurement.
 * @param scope - Calendar prefix being explored, or empty for all dates.
 * @returns Heading text, or the empty-selection explanation.
 */
export function viewHeading(periods: number, metric: string, scope: string) {
  return periods ? metric + ' · ' + (scope || 'All dates') : EMPTY_HEADING
}

/**
 * Describe which periods the bounded window currently shows.
 * @param start - Zero-based index of the first visible period.
 * @param limit - Exclusive index after the last visible period.
 * @param total - Number of periods in the series.
 * @returns Visible range caption.
 */
export function windowCaption(start: number, limit: number, total: number) {
  return (
    'Periods ' +
    number(start + 1) +
    '–' +
    number(limit) +
    ' of ' +
    number(total) +
    ' · Move through history to change the visible range.'
  )
}

/**
 * Rebuild the chart legend for the active measurement.
 * @param host - Legend container.
 * @param cc - Whether to display the candle keys.
 * @param rolling - Selected moving-average length.
 */
export function legend(host: HTMLElement, cc: boolean, rolling: string) {
  host.replaceChildren()
  if (cc) {
    el(host, 'span', 'Increase', 'key-up')
    el(host, 'span', 'Decrease', 'key-down')
  }
  el(host, 'span', cc ? 'Close' : 'Rate', 'key-line')
  el(host, 'span', rolling + '-period mean', 'key-mean')
}

/**
 * Read the reversal of a candidate period.
 * @param period - Best period so far, if any.
 * @returns Its reversal, or zero before any candidate exists.
 */
function reversal(period: Period | undefined) {
  return period?.reversal ?? 0
}

/**
 * Find the first period with the largest positive reversal.
 * @param series - Periods in calendar order.
 * @returns Peak period, or undefined when nothing reversed.
 */
export function peakReversal(series: readonly Period[]) {
  return series.reduce<Period | undefined>(
    (best, p) => (p.reversal > reversal(best) ? p : best),
    undefined,
  )
}

/**
 * Locate the period to keep selected after the series is rebuilt.
 * @param series - Periods in calendar order.
 * @param date - Preferred date or calendar prefix, if any.
 * @returns Index of the latest related period, else of the final period.
 */
export function savedIndex(series: readonly Period[], date?: string) {
  const saved = date
    ? series.findLastIndex(
        (p) => date.startsWith(p.date) || p.date.startsWith(date),
      )
    : -1
  return saved < 0 ? series.length - 1 : saved
}

/**
 * Press the button of one row and center that row in its scroll region.
 * @param area - Scrollable table region.
 * @param row - Row to mark as selected.
 */
function pressRow(area: HTMLElement, row: HTMLTableRowElement) {
  row.querySelector('button')?.setAttribute('aria-pressed', 'true')
  area.scrollTop = row.offsetTop - area.clientHeight / 2
}

/**
 * Release the button of the previously selected row.
 * @param area - Scrollable table region.
 */
function releaseRow(area: HTMLElement) {
  area
    .querySelector('[aria-pressed="true"]')
    ?.setAttribute('aria-pressed', 'false')
}

/**
 * Move the selected table row into view and synchronize native button state.
 * @param area - Scrollable table region.
 * @param localIndex - Position inside the bounded table window.
 */
export function highlightRow(area: HTMLElement, localIndex: number) {
  releaseRow(area)
  const selected = area.querySelector('tbody')?.rows[localIndex]
  if (selected) pressRow(area, selected)
}
