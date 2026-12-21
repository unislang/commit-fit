/** @file Verify known role and page fragments and reject prototype keys. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { currentPage } from './routing.js'

describe('routing.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('currentPage', () => {
    it('should match known pages and explicit persona fragments only', () => {
      const roles = [{ hash: '#reports/7' }]
      expect(currentPage('#reports/7', roles)).toBe('reports')
      expect(currentPage('#reports/8', roles)).toBe('overview')
      expect(currentPage('#changes/flagged', roles)).toBe('changes')
      expect(currentPage('#changes/other', roles)).toBe('overview')
      expect(currentPage('#constructor', roles)).toBe('overview')
      expect(currentPage('#trends', roles)).toBe('trends')
    })
  })
})
