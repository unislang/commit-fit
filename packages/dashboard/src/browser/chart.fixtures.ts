/** @file Share the ECharts module double and the resize observer stub across chart tests. */

import { vi } from 'vitest'

/** Listener a chart registers for a click on a named point or tile. */
export type ChartClick = (params: { name: string }) => void

/**
 * Stand in for the ECharts core module with one controllable chart.
 * @param chart - Chart double handed to every host.
 * @returns Module exports for a `vi.doMock('echarts/core', …)` factory.
 */
export const chartModule = <T extends object>(chart: T) => ({
  /**
   * Create the controllable chart.
   * @returns Chart double.
   */
  init: () => chart,
  use: vi.fn(),
})

/**
 * Restore the real ECharts core module and drop every module that loaded the double.
 */
export const unmockCharts = () => {
  vi.doUnmock('echarts/core')
  vi.resetModules()
}

/**
 * Build a `ResizeObserver` stand-in that hands every listener to the test.
 * @param capture - Receives the listener of each constructed observer, to keep or to run at once.
 * @returns Observer class for `vi.stubGlobal('ResizeObserver', …)`.
 */
export const resizeObserver = (capture: (listener: () => void) => unknown) =>
  class {
    /**
     * Hand the resize listener to the test.
     * @param listener - Callback run on a size change.
     */
    constructor(listener: () => void) {
      capture(listener)
    }
    /**
     * Stand in for browser resize observation.
     * @returns No observation handle.
     */
    observe() {
      return undefined
    }
  }
