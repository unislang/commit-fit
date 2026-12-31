/** @file Test measure-complexity public exports. */

import { describe, it, expect } from 'vitest'
import * as api from './index.js'
import { createMeasureComplexityStep } from './step.js'
import { measureComplexityInputsSchema } from './inputs.schema.js'
import { measureComplexityOutputsSchema } from './outputs.schema.js'

describe('index.ts', () => {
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
