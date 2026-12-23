/** @file Test compare-reference public exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('exports', () => {
    it('should expose compare-reference contracts and factory', () => {
      expect(Object.keys(api).sort()).toEqual(
        [
          'compareReferenceInputsSchema',
          'compareReferenceOutputsSchema',
          'createCompareReferenceStep',
        ].sort(),
      )
    })
  })
})
