/** @file Check motion preferences and gaps between calendar observations. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { qualitySeries } from '@commit-fit/reporting'
import { analyze } from '@commit-fit/analysis'
import { chartMotion, connected } from './chart-motion.js'

describe('chart-motion.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('chartMotion', () => {
    it('should animate only comparable updates with browser support', (t) => {
      t.onTestFinished(() => {
        vi.unstubAllGlobals()
      })
      vi.stubGlobal('matchMedia', undefined)
      expect(chartMotion().animation).toBe(false)
      const query = vi.fn().mockReturnValue({ matches: true })
      vi.stubGlobal('matchMedia', query)
      expect(chartMotion(false).animation).toBe(false)
      expect(query).toHaveBeenCalledTimes(0)
      expect(chartMotion()).toMatchObject({
        animation: true,
        animationDuration: 0,
        animationDurationUpdate: 200,
      })
      expect(query).toHaveBeenCalledExactlyOnceWith(
        '(prefers-reduced-motion: no-preference)',
      )
      query.mockReturnValue({ matches: false })
      expect(chartMotion()).toMatchObject({
        animation: false,
        animationDurationUpdate: 0,
      })
    })
  })

  describe('connected', () => {
    it('should allow a measured zero and adjacent moves, skipping gaps, missing values and jumps', () => {
      const series = qualitySeries(
        ['2024-12-01', '2025-01-01', '2025-02-01', '2025-04-01'].map((date) =>
          analyze({
            id: date,
            date,
            name: 'A',
            email: 'a',
            parents: [],
            subject: 'feat: example',
            files: [],
            message: '',
            diff: '',
          }),
        ),
        'Corrective changes',
        3,
        7,
      )
      expect(connected(series, -1, 0)).toBe(false)
      expect(connected(series, 0, 1)).toBe(true)
      expect(connected(series, 1, 0)).toBe(true)
      expect(connected(series, 0, 2)).toBe(false)
      expect(connected(series, 2, 3)).toBe(false)
      const gap = series.map((point, i) =>
        i === 1 ? { ...point, close: null } : point,
      )
      expect(connected(gap, 0, 1)).toBe(false)
      expect(connected(gap, 1, 2)).toBe(false)
    })
  })
})
