/** @file Limit chart motion to comparable observations and respect system preferences. */
import { previousPeriod, type Period } from '@commit-fit/reporting'

/**
 * Keep first paint immediate and consult the current motion preference on every update.
 * @param comparable - Whether the two chart states represent comparable observations.
 * @returns ECharts update settings with no motion on unsupported browsers.
 */
export function chartMotion(comparable = true) {
  const animation =
    comparable &&
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: no-preference)').matches
  return {
    animation,
    animationDuration: 0,
    animationDurationUpdate: animation ? 200 : 0,
    animationEasingUpdate: 'cubicOut' as const,
  }
}

/**
 * Permit movement in either direction between neighboring calendar measurements.
 * @param periods - Current page of observations.
 * @param from - Previous local position, or -1 after a redraw.
 * @param to - Requested local position.
 * @returns Whether a continuous measured segment joins both selections.
 */
export function connected(periods: Period[], from: number, to: number) {
  const later = Math.max(from, to)
  return (
    Math.abs(from - to) === 1 &&
    previousPeriod(periods, later) !== null &&
    periods[later]?.close !== null
  )
}
