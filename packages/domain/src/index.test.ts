/** @file Test domain exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { bucket, matchesSearch, reportSchema, reviewSchema } from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('domain exports', () => {
    it.each([
      ['reportSchema', reportSchema],
      ['reviewSchema', reviewSchema],
      ['matchesSearch', matchesSearch],
      ['bucket', bucket],
    ])('should expose %s', (_name, member) => {
      expect(member).toBeDefined()
    })
  })
})
