/** @file Test quality chart series and coverage gaps. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { qualityOptions } from './quality-chart.js'
import type { Period } from '@commit-fit/reporting'

describe('quality-chart.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('qualityOptions', () => {
    it('should render measured ranges, rates and a zoom window around the inspection month', () => {
      const row: Period = {
        date: '2025-02',
        eligible: 1,
        rows: [],
        selected: [],
        open: 0,
        low: -1,
        high: 4,
        close: 3,
        average: null,
        increases: 4,
        decreases: 1,
        reversal: 1,
      }
      const chart = qualityOptions(
        [...Array.from({ length: 14 }, () => row), { ...row, close: null }],
        true,
        3,
        { index: 14, previous: 13 },
        'month',
      )
      expect(chart.dataZoom).toMatchObject([{ startValue: 1, endValue: 14 }])
      expect(chart.series).toHaveLength(4)
      expect(chart.series).toMatchObject([{}, {}, {}, { data: [] }])
      const rate = qualityOptions(
        [row],
        false,
        6,
        { index: 0, previous: -1 },
        'month',
      )
      expect(rate.dataZoom).toEqual([])
      expect(rate.series).toMatchObject([
        {},
        {},
        {},
        { data: [{ id: 'cursor', name: row.date, value: [0, 3] }] },
      ])
      expect(
        qualityOptions([], true, 3, { index: 0, previous: -1 }, 'day').series,
      ).toMatchObject([{}, {}, {}, { data: [] }])
    })
  })
})
