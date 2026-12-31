/** @file Test verify-implementation input validation. */

import { describe, it, expect } from 'vitest'
import { verifyImplementationInputsSchema } from './inputs.schema.js'

describe('inputs.schema.ts', () => {
  describe('verifyImplementationInputsSchema.parse', () => {
    it('should accept only its declared inputs', () => {
      const input = { edits: [], referenceMatch: 0.9 }
      expect(verifyImplementationInputsSchema.parse(input)).toEqual(input)
      expect(
        verifyImplementationInputsSchema.safeParse({
          ...input,
          reference: 'private',
        }).success,
      ).toBe(false)
    })
  })
})
