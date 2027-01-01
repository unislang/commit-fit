/** @file Test verify-implementation input validation. */

import { describe, it, expect } from 'vitest'
import { verifyImplementationInputsSchema } from './inputs.schema.js'
import { admitsReference } from '../isolation.fixtures.js'

describe('inputs.schema.ts', () => {
  describe('verifyImplementationInputsSchema.parse', () => {
    it('should accept only its declared inputs', () => {
      const input = { edits: [], referenceMatch: 0.9 }
      expect(verifyImplementationInputsSchema.parse(input)).toEqual(input)
      expect(admitsReference(verifyImplementationInputsSchema, input)).toBe(
        false,
      )
    })
  })
})
