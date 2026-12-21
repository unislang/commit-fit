/** @file Verify comparison labels independently of chart layout. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { signed } from './overview.js'

describe('overview.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('signed', () => {
    it('should distinguish increases, decreases, and zero', () => {
      expect([1, -1, 0].map(signed)).toEqual(['+1', '-1', '0'])
    })
  })
})
