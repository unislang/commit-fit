/** @file Test the shared chart module double and resize observer stub. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chartModule, resizeObserver, unmockCharts } from './chart.fixtures.js'

describe('chart.fixtures.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('chartModule', () => {
    it('should hand the same chart to every host and record registrations', () => {
      const chart = { resize: vi.fn() }
      const module = chartModule(chart)

      module.use('renderer')

      expect(module.init()).toBe(chart)
      expect(module.init()).toBe(chart)
      expect(module.use).toHaveBeenCalledExactlyOnceWith('renderer')
      expect(chart.resize).toHaveBeenCalledTimes(0)
    })
  })

  describe('unmockCharts', () => {
    it('should restore the chart module and reset loaded modules once', () => {
      const unmock = vi.spyOn(vi, 'doUnmock').mockReturnValue()
      const reset = vi.spyOn(vi, 'resetModules').mockReturnValue(vi)

      unmockCharts()

      expect(unmock).toHaveBeenCalledExactlyOnceWith('echarts/core')
      expect(reset).toHaveBeenCalledExactlyOnceWith()
    })
  })

  describe('resizeObserver', () => {
    it('should hand over one listener per observer in construction order', () => {
      const capture = vi.fn<(listener: () => void) => void>()
      const Observer = resizeObserver(capture)
      const first = vi.fn()
      const second = vi.fn()

      const observers = [new Observer(first), new Observer(second)]

      expect(capture.mock.calls).toEqual([[first], [second]])
      expect(observers).toHaveLength(2)
      expect(first).toHaveBeenCalledTimes(0)
      expect(second).toHaveBeenCalledTimes(0)
    })

    it('should let the test run a listener at once', () => {
      const Observer = resizeObserver((listener) => {
        listener()
      })
      const listener = vi.fn()

      const observer = new Observer(listener)

      expect(() => {
        observer.observe()
      }).not.toThrow()
      expect(listener).toHaveBeenCalledExactlyOnceWith()
    })
  })
})
