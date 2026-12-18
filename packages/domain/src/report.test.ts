/** @file Test commit and report contracts. */

import { test, expect } from 'vitest'
import { reportSchema, reviewSchema } from './report.js'
test('rejects bad report and model response shapes', () => {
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
