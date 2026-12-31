/** @file Test the Missing function documentation pattern definition. */

import { describe, expect, it } from 'vitest'
import { patternSchema } from '../pattern-schema.js'
import { missingFunctionDocumentation } from './missing-function-documentation.js'

describe('missing-function-documentation.ts', () => {
  describe('missingFunctionDocumentation', () => {
    it('should satisfy the pattern schema', () => {
      expect(patternSchema.parse(missingFunctionDocumentation)).toEqual(
        missingFunctionDocumentation,
      )
    })

    it('should anchor on a function and measure @documentation by missing', () => {
      const { query, measure } = missingFunctionDocumentation.signature
      expect(query.role).toBe('function')
      expect(measure).toMatchObject({
        kind: 'missing',
        capture: 'documentation',
      })
    })

    it('should report from its threshold', () => {
      expect(missingFunctionDocumentation.threshold).toEqual({ value: 1 })
    })

    it('should have no chart metric in either language', () => {
      expect('metric' in missingFunctionDocumentation).toBe(false)
      expect('metric' in missingFunctionDocumentation.translations.es).toBe(
        false,
      )
    })
  })
})
