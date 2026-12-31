/** @file Test a concern's trajectory headline, table rows and chart options. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConcernTotal } from '@commit-fit/reporting'
import {
  cumulative,
  growthOptions,
  growthRows,
  growthSummary,
  signedAmount,
} from './growth-chart.js'

describe('growth-chart.ts', () => {
  /**
   * Build one period of measured complexity.
   * @param date - Period label.
   * @param level - Measured level at the close of the period.
   * @param added - Complexity added in the period.
   * @param removed - Complexity removed in the period.
   * @returns Total fixture.
   */
  const total = (
    date: string,
    level: number,
    added = 0,
    removed = 0,
  ): ConcernTotal => ({ date, level, added, removed, commits: ['a', 'b'] })
  /**
   * Build one period of a counted concern.
   * @param date - Period label.
   * @param added - Amount counted in the period.
   * @returns Total fixture.
   */
  const counted = (date: string, added: number): ConcernTotal => ({
    date,
    added,
    removed: 0,
    level: null,
    commits: ['a'],
  })

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('signedAmount', () => {
    it.each([
      [1234.4, '+1,234'],
      [-5, '−5'],
      [0, '0'],
    ])('should format %d as %s', (value, expected) => {
      expect(signedAmount(value)).toBe(expected)
    })
  })

  describe('cumulative', () => {
    it('should accumulate net movement from the start of the selection', () => {
      const totals = [
        total('2025-01', 100, 5),
        total('2025-02', 130, 40, 10),
        total('2025-03', 120, 0, 12),
      ]

      expect(cumulative(totals)).toEqual([5, 35, 23])
      expect(cumulative([])).toEqual([])
    })
  })

  describe('growthSummary', () => {
    it.each([[[]], [[total('2025-01', 0)]]])(
      'should explain an unmeasured selection',
      (totals) => {
        expect(growthSummary(totals, 'complexity')).toMatchObject({
          headline: 'No complexity was measured in this selection',
          peak: -1,
        })
      },
    )

    it('should state the net change, the steepest period and the level', () => {
      const totals = [
        total('2025-01', 100, 0),
        total('2025-02', 130, 40, 10),
        total('2025-03', 150, 20),
      ]

      expect(growthSummary(totals, 'complexity')).toEqual({
        headline: 'Complexity grew by +50 from 2025-01 to 2025-03',
        detail: 'Largest increase: 2025-02 (+30) · Measured level now 150',
        peak: 1,
      })
    })

    it('should report a fall without a positive peak', () => {
      const totals = [total('2025-01', 80), total('2025-02', 60, 0, 20)]

      expect(growthSummary(totals, 'complexity')).toEqual({
        headline: 'Complexity fell by −20 from 2025-01 to 2025-02',
        detail: 'No period added complexity on balance · Measured level now 60',
        peak: -1,
      })
    })

    it('should describe an unchanged level and a single period', () => {
      expect(
        growthSummary([total('2025-01', 7), total('2025-02', 7)], 'complexity')
          .headline,
      ).toBe('Complexity changed by 0 from 2025-01 to 2025-02')
      expect(
        growthSummary([total('2025-01', 7, 7)], 'complexity'),
      ).toMatchObject({
        headline: 'Complexity grew by +7 in 2025-01',
        peak: 0,
      })
    })
  })

  describe('growthSummary for counted concerns', () => {
    it('should state the count, the busiest period and no level', () => {
      const totals = [counted('2025-01', 4), counted('2025-02', 9)]

      expect(growthSummary(totals, 'findings')).toEqual({
        headline: '13 review findings from 2025-01 to 2025-02',
        detail: 'Most in one period: 2025-02 (+9)',
        peak: 1,
      })
    })

    it.each([
      ['findings', 'No review findings in this selection'],
      [
        'untested',
        'Every source change in this selection came with a test change',
      ],
    ] as const)('should explain a selection without %s', (key, headline) => {
      expect(growthSummary([counted('2025-01', 0)], key)).toMatchObject({
        headline,
        peak: -1,
      })
    })
  })

  describe('growthRows', () => {
    it('should leave the level blank for a counted concern', () => {
      expect(
        growthRows([counted('2025-01', 4), counted('2025-02', 9)]),
      ).toEqual([
        ['2025-01', '+4', '+4', '0', '—', '1'],
        ['2025-02', '+13', '+9', '0', '—', '1'],
      ])
    })

    it('should mirror the plotted values as text', () => {
      const totals = [total('2025-01', 1000, 5), total('2025-02', 1300, 40, 10)]

      expect(growthRows(totals)).toEqual([
        ['2025-01', '+5', '+5', '0', '1,000', '2'],
        ['2025-02', '+35', '+40', '−10', '1,300', '2'],
      ])
    })
  })

  describe('growthOptions', () => {
    it('should align the level with movement and mark the selected period', () => {
      const totals = [total('2025-01', 100, 5), total('2025-02', 130, 40, 10)]

      const options = growthOptions(totals, 1, 'complexity')

      expect(options.xAxis).toMatchObject([
        { data: ['2025-01', '2025-02'] },
        { data: ['2025-01', '2025-02'], gridIndex: 1 },
      ])
      expect(options.series).toMatchObject([
        {
          type: 'line',
          data: [5, 35],
          markLine: { data: [{ xAxis: '2025-02' }] },
        },
        { type: 'bar', name: 'Added', data: [5, 40], stack: 'movement' },
        { type: 'bar', name: 'Removed', data: [-0, -10] },
      ])
      expect(options.title).toMatchObject([
        { text: 'Net change so far' },
        { text: 'Added and removed each period' },
      ])
      expect(options.animation).toBe(false)
    })

    it('should leave the marker out when no period is selected', () => {
      expect(
        growthOptions([total('2025-01', 1)], -1, 'complexity').series,
      ).toMatchObject([
        { markLine: { data: [], label: { formatter: '' } } },
        {},
        {},
      ])
    })

    it('should chart a counted concern as one running line and one bar series', () => {
      const options = growthOptions(
        [counted('2025-01', 4), counted('2025-02', 9)],
        0,
        'corrective',
      )

      expect(options.title).toMatchObject([
        { text: 'Total so far' },
        { text: 'Each period' },
      ])
      expect(options.series).toMatchObject([
        { type: 'line', name: 'Total so far', data: [4, 13] },
        { type: 'bar', name: 'Corrective work', data: [4, 9] },
      ])
      expect(options.series).toHaveLength(2)
    })
  })
})
