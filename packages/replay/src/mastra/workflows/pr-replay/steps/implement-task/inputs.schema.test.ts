/** @file Test implement-task input validation. */

import { describe, it, expect } from 'vitest'
import { implementTaskInputsSchema } from './inputs.schema.js'

describe('inputs.schema.ts', () => {
  describe('implementTaskInputsSchema.parse', () => {
    it('should accept only the selected guidance at run time', () => {
      for (const variant of ['baseline', 'candidate'])
        expect(implementTaskInputsSchema.parse({ variant })).toEqual({
          variant,
        })
      expect(
        implementTaskInputsSchema.safeParse({ variant: 'head' }).success,
      ).toBe(false)
      expect(
        implementTaskInputsSchema.safeParse({
          variant: 'baseline',
          files: ['secret'],
        }).success,
      ).toBe(false)
    })
  })
})
