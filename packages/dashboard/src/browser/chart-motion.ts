/** @file Limit chart motion to comparable observations and respect system preferences. */
import { previousPeriod, type Period } from '@commit-fit/reporting'

/**
 * Consult the system motion preference where the browser exposes it.
 * @param comparable - Whether the two chart states represent comparable observations.
 * @returns Whether a comparable update may move without ignoring a reduced-motion request.
 */
function motionAllowed(comparable: boolean) {
  if (!comparable) return false
  if (typeof globalThis.matchMedia !== 'function') return false
  return globalThis.matchMedia('(prefers-reduced-motion: no-preference)')
    .matches
}

/**
 * Keep first paint immediate and consult the current motion preference on every update.
 * @param comparable - Whether the two chart states represent comparable observations.
 * @returns ECharts update settings with no motion on unsupported browsers.
 */
export function chartMotion(comparable = true) {
  const animation = motionAllowed(comparable)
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
    closed(periods, later)
  )
}

/**
 * Check that the period at a position, when one exists, has a closing measurement.
 * @param periods - Current page of observations.
 * @param index - Later of the two selections.
 * @returns Whether no period at that position lacks a close value.
 */
function closed(periods: Period[], index: number) {
  return periods
    .slice(index, index + 1)
    .every((period) => period.close !== null)
}
