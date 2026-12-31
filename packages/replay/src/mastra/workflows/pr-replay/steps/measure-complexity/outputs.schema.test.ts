/** @file Test measure-complexity result validation. */

import { describe, it, expect } from 'vitest'
import { measureComplexityOutputsSchema } from './outputs.schema.js'

describe('outputs.schema.ts', () => {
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
