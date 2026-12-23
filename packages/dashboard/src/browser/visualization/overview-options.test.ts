/** @file Test chart series alignment and timeline bounds. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import {
  monthlyOptions,
  complexityOptions,
  rangeRows,
  rangeOptions,
} from './overview-options.js'
describe('overview-options.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('monthlyOptions', () => {
    it('should only zoom for more than twelve months', () => {
      expect(monthlyOptions([]).dataZoom).toEqual([])
      const months = Array.from(
        { length: 13 },
        (_, i): [string, { total: number; flags: number }] => [
          String(i),
          { total: i, flags: 0 },
        ],
      )
      expect(monthlyOptions(months).dataZoom).toMatchObject([
        { startValue: 1, endValue: 12 },
      ])
    })
  })
  describe('complexityOptions', () => {
    it('should anchor an empty window to zero', () => {
      expect(complexityOptions([]).dataZoom).toMatchObject([{ startValue: 0 }])
    })
  })
  describe('rangeRows', () => {
    it('should keep empty buckets in the same order as the bars', () => {
      expect(rangeRows(['x', 'y'], new Map([['y', 1]]), 3)).toEqual({
        labels: ['x', 'y'],
        counts: [0, 1],
        rows: [
          ['x', '0', '0%'],
          ['y', '1', '33%'],
        ],
      })
    })
  })
  describe('rangeOptions', () => {
    it('should bind accessible labels to the correct data index', () => {
      const chart = rangeOptions(rangeRows(['x'], new Map(), 0), 'blue')
      expect(chart.series).toMatchObject([
        { data: [0], itemStyle: { color: 'blue' } },
      ])
    })
  })
})
