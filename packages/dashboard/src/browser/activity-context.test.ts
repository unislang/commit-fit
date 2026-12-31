/** @file Verify stable activity comparisons independent of the displayed months. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { ok as assertFixture } from 'node:assert/strict'
import { monthlyContext, type MonthContext } from './activity-context.js'

describe('activity-context.ts', () => {
  /**
   * Require the comparison computed for a month.
   * @param result - Comparisons by month key.
   * @param month - Month key to read.
   * @returns The comparison for that month.
   * @throws If the month was not classified.
   */
  function contextOf(result: ReadonlyMap<string, MonthContext>, month: string) {
    const context = result.get(month)
    assertFixture(context)
    return context
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('monthlyContext', () => {
    it('should use only prior active months and include both normal range boundaries', () => {
      for (const [value, band] of [
        [1, 'below'],
        [2, 'typical'],
        [6, 'typical'],
        [7, 'above'],
        [8, 'spike'],
      ] as const) {
        const result = monthlyContext(
          new Map([
            ['2026-02', value],
            ['invalid', 999],
            ['2025-03', 4],
            ['2025-02', 20],
            ['2025-01', 3],
          ]),
        )
        expect(contextOf(result, '2026-02').band).toBe(band)
        expect(contextOf(result, '2026-02').explanation).toContain('4 median')
        expect(contextOf(result, 'invalid').band).toBe('sparse')
        expect(contextOf(result, '2025-03').band).toBe('sparse')
      }
    })
    it('should limit history to six months, handle ties and avoid a zero denominator', () => {
      const months = new Map(
        [100, 100, 0, 0, 0, 0, 5, 7, 4, 8].map((n, i) => [
          '2025-' + String(i + 1).padStart(2, '0'),
          n,
        ]),
      )
      const results = monthlyContext(months)
      expect(contextOf(results, '2025-09').band).toBe('sparse')
      expect(contextOf(results, '2025-10').explanation).toContain(
        '2 median across 6',
      )
    })
  })
})
