/** @file Test verify-implementation result validation. */

import { describe, it, expect } from 'vitest'
import { verifyImplementationOutputsSchema } from './outputs.schema.js'

describe('outputs.schema.ts', () => {
  describe('verifyImplementationOutputsSchema.parse', () => {
    it('should reject out-of-range results', () => {
      const output = { passed: false }
      expect(verifyImplementationOutputsSchema.parse(output)).toEqual(output)
      expect(
        verifyImplementationOutputsSchema.safeParse({ ...output, passed: -1 })
          .success,
      ).toBe(false)
    })
  })
})
