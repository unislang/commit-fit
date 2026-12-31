/** @file Test domain exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { bucket, matchesSearch, reportSchema, reviewSchema } from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe.each([
    ['reportSchema', reportSchema],
    ['reviewSchema', reviewSchema],
    ['matchesSearch', matchesSearch],
    ['bucket', bucket],
  ])('%s', (_name, member) => {
    it('should be exposed', () => {
      expect(member).toBeDefined()
    })
  })
})
