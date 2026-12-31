/** @file Test verify-implementation public exports. */

import { describe, it, expect } from 'vitest'
import * as api from './index.js'
import { createVerifyImplementationStep } from './step.js'
import { verifyImplementationInputsSchema } from './inputs.schema.js'
import { verifyImplementationOutputsSchema } from './outputs.schema.js'

describe('index.ts', () => {
  describe('verify-implementation exports', () => {
    it('should expose only the verify-implementation factory and its contracts', () => {
      expect({ ...api }).toEqual({
        createVerifyImplementationStep,
        verifyImplementationInputsSchema,
        verifyImplementationOutputsSchema,
      })
    })
  })
})
