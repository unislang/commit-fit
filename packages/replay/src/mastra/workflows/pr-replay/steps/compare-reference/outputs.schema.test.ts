/** @file Test compare-reference result validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { compareReferenceOutputsSchema } from './outputs.schema.js'

describe('outputs.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compareReferenceOutputsSchema.parse', () => {
    it('should reject out-of-range results', () => {
      const output = { referenceMatch: 0.5 }
      expect(compareReferenceOutputsSchema.parse(output)).toEqual(output)
      expect(
        compareReferenceOutputsSchema.safeParse({
          ...output,
          referenceMatch: -1,
        }).success,
      ).toBe(false)
    })
  })
})
