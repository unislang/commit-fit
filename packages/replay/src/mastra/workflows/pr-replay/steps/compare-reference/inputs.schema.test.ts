/** @file Test compare-reference input validation. */

import { describe, it, expect } from 'vitest'
import { compareReferenceInputsSchema } from './inputs.schema.js'

describe('inputs.schema.ts', () => {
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
