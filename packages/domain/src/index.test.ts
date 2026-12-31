/** @file Test domain exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { bucket, matchesSearch, reportSchema, reviewSchema } from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reportSchema', () => {
    it('should expose the report contract', () => {
      expect(reportSchema.safeParse(null).success).toBe(false)
    })
  })

  describe('reviewSchema', () => {
    it('should expose the review contract', () => {
      expect(reviewSchema.safeParse({}).success).toBe(false)
    })
  })

  describe('matchesSearch', () => {
    it('should expose search matching', () => {
      expect(matchesSearch).toBeTypeOf('function')
    })
  })

  describe('bucket', () => {
    it('should expose date bucketing', () => {
      expect(bucket).toBeTypeOf('function')
    })
  })
})
