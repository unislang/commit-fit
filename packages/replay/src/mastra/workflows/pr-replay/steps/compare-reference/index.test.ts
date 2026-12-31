/** @file Test compare-reference public exports. */

import { describe, it, expect } from 'vitest'
import * as api from './index.js'
import { createCompareReferenceStep } from './step.js'
import { compareReferenceInputsSchema } from './inputs.schema.js'
import { compareReferenceOutputsSchema } from './outputs.schema.js'

describe('index.ts', () => {
  describe('compare-reference exports', () => {
    it('should expose only the compare-reference factory and its contracts', () => {
      expect({ ...api }).toEqual({
        createCompareReferenceStep,
        compareReferenceInputsSchema,
        compareReferenceOutputsSchema,
      })
    })
  })
})
