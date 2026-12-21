/** @file Test health rules and checkpoint schemas. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { healthPolicy } from './health.js'

describe('health.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('healthPolicy.parse', () => {
    it('should validate policies and reject unsafe rule configurations', () => {
      const first = healthPolicy.parse({}).rules[0]
      expect(healthPolicy.safeParse({ rules: [first, first] }).success).toBe(
        false,
      )
      expect(
        healthPolicy.safeParse({
          rules: [
            {
              ...first,
              conditions: { all: [{ fact: 'a', operator: 'eval', value: 1 }] },
            },
          ],
        }).success,
      ).toBe(false)
    })
  })
})
