/** @file Check robust reference bands, metric direction, missing evidence and safety gates. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { assess, historical } from './outcome-metrics.js'

describe('outcome-metrics.ts', () => {
  const metric = { name: 'Cost', unit: 'ms', action: 'Verify' }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('historical', () => {
    it('should use only earlier nonmissing observations and respects direction', () => {
      const rows = Object.freeze([1, null, 5, 7, 3])
      expect(historical(metric, [9, ...rows], 4)).toMatchObject({
        reference: 4,
        low: 2.5,
        high: 5.5,
        samples: 4,
        status: 'Below norm',
      })
      expect(historical(metric, [2, ...rows], 4).status).toBe('Above norm')
      expect(historical(metric, [5.5, ...rows], 4).status).toBe('In range')
      expect(
        historical({ ...metric, higherIsBetter: true }, [7, ...rows], 4).status,
      ).toBe('Above norm')
      for (const values of [[], [1], [null, ...rows], [2, 4, 6, 8]])
        expect(historical(metric, values, 4).status).toBe('Insufficient data')
    })
    it('should suppress non-finite percentiles when the baseline is unknown', () => {
      expect(historical(metric, [0], 3)).toMatchObject({
        reference: null,
        low: null,
        high: null,
        samples: 0,
        status: 'Insufficient data',
      })
    })
  })

  describe('assess', () => {
    it('should protect against selection bias and malformed bands', () => {
      const v = {
        current: 0,
        reference: 2,
        low: 2,
        high: 2,
        samples: 3,
        minimum: 3,
      }
      expect(assess(metric, v, true).status).toBe('Trade-off')
      for (const key of ['reference', 'low', 'high'])
        expect(assess(metric, { ...v, [key]: null }).status).toBe(
          'Insufficient data',
        )
    })
  })
})
