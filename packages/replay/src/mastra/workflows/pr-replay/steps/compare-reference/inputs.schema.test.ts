/** @file Test compare-reference input validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { compareReferenceInputsSchema } from './inputs.schema.js'

describe('inputs.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compareReferenceInputsSchema.parse', () => {
    it('should accept only its declared inputs', () => {
      const input = { edits: [] }
      expect(compareReferenceInputsSchema.parse(input)).toEqual(input)
      expect(
        compareReferenceInputsSchema.safeParse({
          ...input,
          reference: 'private',
        }).success,
      ).toBe(false)
    })
  })
})
