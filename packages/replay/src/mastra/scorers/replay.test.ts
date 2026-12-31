/** @file Test acceptance and reference scoring. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { acceptanceScorer, referenceScorer } from './replay.js'

describe('replay.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('acceptanceScorer.run', () => {
    it.each([
      [{ completed: true, changed: true, passed: false }, 0],
      [{ completed: false, changed: true, passed: true }, 0],
      [{ completed: true, changed: false, passed: true }, 0],
      [{ completed: true, changed: true, passed: true }, 1],
    ])('should score %o as %i', async (output, score) => {
      const result = await acceptanceScorer.run({ input: 'task', output })
      expect(result.score).toBe(score)
    })
  })

  describe('referenceScorer.run', () => {
    it('should score partial reference agreement', async () => {
      const result = await referenceScorer.run({
        input: 'task',
        output: [true, false],
      })
      expect(result.score).toBe(0.5)
    })
  })
})
