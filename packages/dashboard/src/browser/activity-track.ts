/** @file Pair a compact activity histogram with a native range control. */

import type { Period } from '@commit-fit/reporting'
import { el } from './element.js'
import { number } from './time-inspector.js'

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
   * Locate the histogram bar representing a period.
   * @param index - Zero-based period position.
   * @returns Zero-based bar position.
   */
  const bucket = (index: number) => Math.floor((index * bins) / periods.length)
  /**
   * Rebuild histogram bars and slider bounds for a new time range.
   * @param series - Ordered periods.
   */
  function draw(series: Period[]) {
    periods = series
    bins = Math.min(96, series.length)
    slider.max = String(Math.max(0, series.length - 1))
    histogram.replaceChildren()
    first.textContent = series[0]?.date ?? ''
    last.textContent = series.at(-1)?.date ?? ''
    const counts = Array.from({ length: bins }, () => 0)
    for (const [index, p] of series.entries()) {
      const i = bucket(index)
      counts[i] = Number(counts[i]) + p.rows.length
    }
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
    const count =
      number(point.rows.length) +
      (point.rows.length === 1 ? ' commit' : ' commits')
    slider.setAttribute('aria-valuetext', point.date + ' · ' + count)
    volume.textContent =
      count + (bins < periods.length ? ' · bars group periods' : '')
    histogram.querySelector('.current')?.classList.remove('current')
    histogram.children[bucket(index)]?.classList.add('current')
  }
  return { slider, draw, show }
}
