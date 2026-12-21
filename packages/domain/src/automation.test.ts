/** @file Test automation report validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { automationSchema } from './automation.js'

describe('automation.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('automationSchema.parse', () => {
    it('should keep unavailable metadata distinct from an empty list', () => {
      expect(
        automationSchema.parse({
          workflows: [],
          dependabot: [],
          comparison: { captured: 'today', keys: null },
        }).comparison?.keys,
      ).toBeNull()
    })
  })
})
