/** @file Test measure-complexity result validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { measureComplexityOutputsSchema } from './outputs.schema.js'

describe('outputs.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('measureComplexityOutputsSchema.parse', () => {
    it('should reject out-of-range results', () => {
      const output = {
        complexity: 2,
        complexityDelta: -1,
        measuredFiles: 1,
        measuredPaths: ['a'],
      }
      expect(measureComplexityOutputsSchema.parse(output)).toEqual(output)
      expect(
        measureComplexityOutputsSchema.safeParse({ ...output, complexity: -1 })
          .success,
      ).toBe(false)
    })
  })
})
