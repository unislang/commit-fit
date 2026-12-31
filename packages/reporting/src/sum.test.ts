/** @file Test adding up measured values. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sum } from './sum.js'

describe('sum.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('sum', () => {
    it.each([
      [[], 0],
      [[4], 4],
      [[1, 2, 3.5], 6.5],
      [[5, -7], -2],
    ] as const)('should total %j as %d', (values, expected) => {
      expect(sum(values)).toBe(expected)
    })

    it('should propagate a missing measurement as NaN', () => {
      expect(sum([1, Number.NaN])).toBeNaN()
    })
  })
})
