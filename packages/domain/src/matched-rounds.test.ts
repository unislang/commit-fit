/** @file Verify ordered pairs before computing replay statistics. */
import { describe, it, expect } from 'vitest'
import { matchedRounds } from './matched-rounds.js'
describe('matched-rounds.ts', () => {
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
