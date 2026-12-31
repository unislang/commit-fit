/** @file Test automation report validation. */

import { describe, it, expect } from 'vitest'
import { automationSchema } from './automation.js'

describe('automation.ts', () => {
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
