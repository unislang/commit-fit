/** @file Test the shared unmeasured period fixture. */

import { describe, expect, it } from 'vitest'
import { emptyPeriod } from './period.fixtures.js'

describe('period.fixtures.ts', () => {
  describe('emptyPeriod', () => {
    it('should date the period and leave its measurements absent', () => {
      expect(emptyPeriod.date).toBe('2025-01')
      expect([emptyPeriod.close, emptyPeriod.average]).toEqual([null, null])
      expect([emptyPeriod.rows, emptyPeriod.selected]).toEqual([[], []])
    })

    it('should record no movement', () => {
      const { eligible, open, low, high } = emptyPeriod
      const { increases, decreases, reversal } = emptyPeriod

      expect([eligible, open, low, high]).toEqual([0, 0, 0, 0])
      expect([increases, decreases, reversal]).toEqual([0, 0, 0])
    })
  })
})
