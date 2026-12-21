/** @file Verify ordered pairs before computing replay statistics. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { matchedRounds } from './matched-rounds.js'
describe('matched-rounds.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('matchedRounds', () => {
    it.each([
      [[], true],
      [['baseline'], false],
      [['candidate', 'candidate'], false],
      [['baseline', 'candidate', 'candidate', 'baseline'], true],
    ] as const)('should validate adjacent variants %j', (names, expected) => {
      const trials = names.map((variant) => ({ variant }))
      expect(matchedRounds(trials)).toBe(expected)
    })
  })
})
