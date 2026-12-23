/** @file Test score-acceptance result validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { scoreAcceptanceOutputsSchema } from './outputs.schema.js'

describe('outputs.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('scoreAcceptanceOutputsSchema.parse', () => {
    it('should reject out-of-range results', () => {
      const output = { acceptance: 0 }
      expect(scoreAcceptanceOutputsSchema.parse(output)).toEqual(output)
      expect(
        scoreAcceptanceOutputsSchema.safeParse({ ...output, acceptance: -1 })
          .success,
      ).toBe(false)
    })
  })
})
