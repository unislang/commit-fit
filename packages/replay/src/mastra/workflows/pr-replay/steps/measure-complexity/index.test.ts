/** @file Test measure-complexity public exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'
import { createMeasureComplexityStep } from './step.js'
import { measureComplexityInputsSchema } from './inputs.schema.js'
import { measureComplexityOutputsSchema } from './outputs.schema.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('measure-complexity exports', () => {
    it('should expose only the measure-complexity factory and its contracts', () => {
      expect({ ...api }).toEqual({
        createMeasureComplexityStep,
        measureComplexityInputsSchema,
        measureComplexityOutputsSchema,
      })
    })
  })
})
