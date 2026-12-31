/** @file Test measure-complexity input validation. */

import { describe, it, expect } from 'vitest'
import { measureComplexityInputsSchema } from './inputs.schema.js'

describe('inputs.schema.ts', () => {
  describe('measureComplexityInputsSchema.parse', () => {
    it('should accept only its declared inputs', () => {
      const input = { edits: [] }
      expect(measureComplexityInputsSchema.parse(input)).toEqual(input)
      expect(
        measureComplexityInputsSchema.safeParse({
          ...input,
          reference: 'private',
        }).success,
      ).toBe(false)
    })
  })
})
