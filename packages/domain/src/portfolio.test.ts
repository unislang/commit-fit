/** @file Test portfolio identity and report validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { portfolioSchema } from './portfolio.js'

describe('portfolio.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('portfolioSchema.safeParse', () => {
    it('should link are only generated from validated report identifiers', () => {
      const entry = {
        owner: 'lab',
        name: 'x',
        key: 'a'.repeat(32),
        commits: 1,
        flagged: 0,
        contributors: 1,
        lines: 0,
        last: null,
        head: 'h',
        limited: false,
      }
      /**
       * Validate a portfolio containing a supplied report key.
       * @param key - Candidate report key.
       * @returns Schema parsing result.
       */
      const parse = (key: string) =>
        portfolioSchema.safeParse({
          generated: 'now',
          repositories: [{ ...entry, key }],
        })
      expect(parse(entry.key).success).toBe(true)
      expect(parse('../outside').success).toBe(false)
    })
  })
})
