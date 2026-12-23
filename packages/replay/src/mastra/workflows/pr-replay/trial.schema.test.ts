/** @file Test validated trial results. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { resultSchema } from './trial.schema.js'

describe('trial.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('resultSchema', () => {
    it('should expose scores and acceptance evidence', () => {
      expect(resultSchema.shape).toHaveProperty('acceptance')
      expect(resultSchema.shape).toHaveProperty('complexityDelta')
      expect(resultSchema.shape).toHaveProperty('passed')
      expect(resultSchema.shape).toHaveProperty('changed')
    })
  })
})
