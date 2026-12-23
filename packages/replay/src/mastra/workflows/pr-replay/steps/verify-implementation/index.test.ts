/** @file Test verify-implementation public exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('exports', () => {
    it('should expose verify-implementation contracts and factory', () => {
      expect(Object.keys(api).sort()).toEqual(
        [
          'verifyImplementationInputsSchema',
          'verifyImplementationOutputsSchema',
          'createVerifyImplementationStep',
        ].sort(),
      )
    })
  })
})
