/** @file Test measure-complexity public exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('exports', () => {
    it('should expose measure-complexity contracts and factory', () => {
      expect(Object.keys(api).sort()).toEqual(
        [
          'measureComplexityInputsSchema',
          'measureComplexityOutputsSchema',
          'createMeasureComplexityStep',
        ].sort(),
      )
    })
  })
})
