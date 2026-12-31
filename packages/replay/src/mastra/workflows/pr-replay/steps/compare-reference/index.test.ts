/** @file Test compare-reference public exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'
import { createCompareReferenceStep } from './step.js'
import { compareReferenceInputsSchema } from './inputs.schema.js'
import { compareReferenceOutputsSchema } from './outputs.schema.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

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
