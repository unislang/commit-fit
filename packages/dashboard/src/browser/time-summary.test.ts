// @vitest-environment jsdom
/** @file Check missing measurements, real zeroes and selected row bindings. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { describeMovement, readout, periodTable } from './time-summary.js'
import type { Period } from '@commit-fit/reporting'
describe('time-summary.ts', () => {
  const point: Period = {
    date: '2025-01',
    rows: [],
    selected: [],
    eligible: 0,
    open: 0,
    low: 0,
    high: 0,
    close: null,
    average: null,
    increases: 0,
    decreases: 0,
    reversal: 0,
  }
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('periodTable', () => {
    it('should keep a gap visible and select the right period', () => {
      const root = document.createElement('div')
      const select = vi.fn()
      periodTable(
        root,
        [point, { ...point, date: '2025-02' }],
        'Month',
        false,
        select,
      )
      root.querySelectorAll('button')[1]?.click()
      expect(select).toHaveBeenCalledExactlyOnceWith(1)
      expect(root.querySelector('tbody')?.textContent).toContain('—')
    })
  })
  describe('readout', () => {
    it('should show a measured zero and the correct direction', () => {
      const snapshot = document.createElement('div')
      const numbers = document.createElement('div')
      readout(
        { snapshot, numbers, scale: 'Month', rolling: '3' },
        { ...point, eligible: 1, close: 0 },
        true,
        1,
      )
      expect(snapshot.textContent).toContain('Balance 0')
      expect(snapshot.textContent).toContain('-1 vs prior month')
    })
  })
  describe('describeMovement', () => {
    it('should distinguish an unknown value from a decrease', () => {
      const tip = document.createElement('div')
      describeMovement(tip, point, false)
      expect(tip.textContent).toContain('No eligible changes')
    })
  })
})
