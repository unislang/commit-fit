/** @file Pair a compact activity histogram with a native range control. */

import type { Period } from '@commit-fit/reporting'
import { el } from './element.js'
import { number } from './time-inspector.js'

/**
 * Read the date bounding a time range, tolerating an empty range.
 * @param period - First or last period when one exists.
 * @returns The period date or an empty label.
 */
function dateOf(period: Period | undefined) {
  return period ? period.date : ''
}

/**
 * Total the commits falling into each histogram bar.
 * @param series - Ordered periods.
 * @param bins - Number of bars to fill.
 * @returns Commit count per bar.
 */
function binCounts(series: readonly Period[], bins: number) {
  const counts = Array.from({ length: bins }, () => 0)
  series.forEach((period, index) => {
    const i = Math.floor((index * bins) / series.length)
    counts[i] = Number(counts[i]) + period.rows.length
  })
  return counts
}

/**
 * Describe the number of commits in a period.
 * @param point - Period supplying the volume.
 * @returns Formatted count with a singular or plural noun.
 */
function commitCount(point: Period) {
  const noun = point.rows.length === 1 ? ' commit' : ' commits'
  return number(point.rows.length) + noun
}

/**
 * Mark only the bar holding the selected period.
 * @param histogram - Parent of the histogram bars.
 * @param position - Zero-based position of the active bar.
 */
function markCurrent(histogram: HTMLElement, position: number) {
  Array.from(histogram.children).forEach((bar, index) =>
    bar.classList.toggle('current', index === position),
  )
}

// The native range keeps a stop for every active period even in a dense display.
/**
 * Create a timeline slider retaining a stop for each active period.
 * @param controls - Parent for histogram and slider.
 * @returns Slider and methods to redraw or select a period.
 */
export function activityTrack(controls: HTMLElement) {
  const track = el(controls, 'div', undefined, 'activity-track')
  const band = el(track, 'div', undefined, 'activity-band')
  const histogram = el(band, 'div')
  histogram.setAttribute('aria-hidden', 'true')
  const slider = el(band, 'input')
  slider.type = 'range'
  slider.min = '0'
  slider.setAttribute('aria-label', 'Move through history')
  const label = el(track, 'small')
  label.setAttribute('aria-hidden', 'true')
  const first = el(label, 'span')
  const volume = el(label, 'span')
  const last = el(label, 'span')
  let periods: Period[] = []
  let bins = 0
  /**
   * Rebuild histogram bars and slider bounds for a new time range.
   * @param series - Ordered periods.
   */
  function draw(series: Period[]) {
    periods = series
    bins = Math.min(96, series.length)
    slider.max = String(Math.max(0, series.length - 1))
    histogram.replaceChildren()
    first.textContent = dateOf(series[0])
    last.textContent = dateOf(series.at(-1))
    const counts = binCounts(series, bins)
    const max = Math.max(...counts)
    for (const count of counts)
      el(histogram, 'i').style.height = String((100 * count) / max) + '%'
  }
  /**
   * Mark the active bar and update the accessible slider value.
   * @param index - Selected period position.
   * @param point - Period supplying date and volume.
   */
  function show(index: number, point: Period) {
    slider.value = String(index)
    const count = commitCount(point)
    const grouped = bins < periods.length ? ' · bars group periods' : ''
    slider.setAttribute('aria-valuetext', point.date + ' · ' + count)
    volume.textContent = count + grouped
    markCurrent(histogram, Math.floor((index * bins) / periods.length))
  }
  return { slider, draw, show }
}
