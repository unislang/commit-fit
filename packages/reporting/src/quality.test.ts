/** @file Test quality trajectories and missing periods. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import type { Commit } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'
import { qualitySeries, previousPeriod, type Period } from './quality.js'

describe('quality.ts', () => {
  /**
   * Create a dated complexity observation.
   * @param day - Calendar day.
   * @param delta - Optional complexity delta.
   * @returns Analyzed commit fixture.
   */
  const change = (day: string, delta?: number) => {
    const c: Commit = {
      id: day,
      name: 'A',
      email: 'user',
      date: day,
      parents: [],
      files: [],
      subject: 'fix: sample',
      type: 'fix',
      title: 'fix: sample',
      scope: 'demo',
      summary: '',
      added: 1,
      deleted: 0,
      author: 'user',
      feature: 'sample',
      reviewed: 'rules',
      findings: [],
      links: [],
    }
    if (delta !== undefined)
      c.complexity = { before: 20, after: 20 + delta, delta, measured: 1 }
    return c
  }

  /**
   * Read one period that the scenario expects the series to contain.
   * @param series - Chronological periods.
   * @param index - Position, negative from the end.
   * @returns The period at that position.
   * @throws If the series has no period there.
   */
  function period(series: Period[], index: number) {
    const found = series.at(index)
    assertFixture(found, 'Expected a period at ' + String(index))
    return found
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('qualitySeries', () => {
    it('should reject invalid moving windows before processing any history', () => {
      for (const window of [0, 0.5, NaN])
        expect(() => qualitySeries([], 'Corrective changes', window)).toThrow(
          RangeError,
        )
    })
    it('should keep intra-month increases and decreases, ignore merges and distinguish missing measurements', () => {
      const merge = change('2025-01-01', 100)
      merge.parents = ['a', 'b']
      const series = qualitySeries(
        [
          change('2025-01-02', -9),
          { ...change('2025-01-03', 4000), baseline: { findings: [] } },
          merge,
          change('2025-01-01', 10),
          change('2025-02-01', 4),
          change('2025-03-10', 0),
          change('2025-05-01'),
          change('invalid'),
        ],
        'Cyclomatic complexity',
        2,
      )
      expect(series).toHaveLength(4)
      expect(series[0]).toMatchObject({
        open: 0,
        low: 0,
        high: 10,
        close: 1,
        reversal: 9,
      })
      expect(period(series, 1).average).toBe(3)
      expect(period(series, 3).close).toBeNull()
      expect(previousPeriod(series, 0)).toBeNull()
      expect(previousPeriod(series, 1)).toBe(1)
      expect(previousPeriod(series, 3)).toBeNull()
    })
    it('should count affected commits once and weight the rolling rate by review coverage', () => {
      const a = change('2025-01-01')
      const b = change('2025-02-10')
      const c = change('2025-02-11')
      const d = change('2025-02-13')
      a.reviewed = 'partial'
      b.reviewed = c.reviewed = 'full'
      const signal = {
        rule: 'DIFF defect signal',
        severity: 'medium' as const,
        detail: 'a',
      }
      a.findings = [signal, signal]
      const rows = [a, b, c, d]
      expect(
        period(qualitySeries(rows, 'DIFF defect signals', 2), 1).average,
      ).toBeCloseTo(100 / 3)
      expect(period(qualitySeries(rows, 'Review findings', 2), 1).average).toBe(
        25,
      )
      expect(
        period(qualitySeries(rows, 'Corrective changes', 2), 1).average,
      ).toBe(100)
      expect(
        period(qualitySeries([d], 'DIFF defect signals', 1), 0).average,
      ).toBeNull()
    })
    it('should preserve the measured balance when zooming across calendar boundaries', () => {
      const rows = [
        change('2024-12-31', 4),
        change('2025-01-01', -2),
        change('2025-01-03', 4),
      ]
      expect(
        period(qualitySeries(rows, 'Cyclomatic complexity', 2, 4), 1).average,
      ).toBe(5)
      expect(
        period(
          qualitySeries(rows, 'Cyclomatic complexity', 2, 10, '2025-01'),
          0,
        ).close,
      ).toBe(2)
      expect(
        period(
          qualitySeries(rows, 'Cyclomatic complexity', 2, 10, '2025-01'),
          -1,
        ).close,
      ).toBe(6)
      expect(
        period(qualitySeries(rows, 'Cyclomatic complexity', 2, 10), 1).average,
      ).toBe(3)
    })
    it('should exclude missing boundary diffs from rate denominators', () => {
      expect(
        qualitySeries(
          [{ ...change('2026-01-01'), diffUnavailable: 'shallow' }],
          'Review findings',
          3,
          7,
        ),
      ).toEqual([])
    })
  })
})
