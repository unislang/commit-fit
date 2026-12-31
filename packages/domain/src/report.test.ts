/** @file Test commit and report contracts. */

import { describe, it, expect } from 'vitest'
import { reportSchema, reviewSchema } from './report.js'

describe('report.ts', () => {
  describe('reportSchema.safeParse', () => {
    it('should reject bad report and model response shapes', () => {
      expect(reportSchema.safeParse({ commits: [] }).success).toBe(false)
      expect(
        reviewSchema.safeParse({
          type: 'merge',
          description: 'x',
          feature: 'foo',
          summary: 'summary',
          findings: [],
        }).success,
      ).toBe(false)
    })
  })
})
