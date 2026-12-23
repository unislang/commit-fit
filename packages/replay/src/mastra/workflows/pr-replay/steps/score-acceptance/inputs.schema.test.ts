/** @file Test score-acceptance input validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { scoreAcceptanceInputsSchema } from './inputs.schema.js'

describe('inputs.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('scoreAcceptanceInputsSchema.parse', () => {
    it('should accept only its declared inputs', () => {
      const input = { changed: false, completed: true, passed: true }
      expect(scoreAcceptanceInputsSchema.parse(input)).toEqual(input)
      expect(
        scoreAcceptanceInputsSchema.safeParse({
          ...input,
          reference: 'private',
        }).success,
      ).toBe(false)
    })
  })
})
