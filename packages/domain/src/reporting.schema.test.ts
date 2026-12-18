/** @file Test view configuration contracts. */

import { test, expect } from 'vitest'
import {
  reportingSchema,
  experimentSchema,
  evidenceSchema,
} from './reporting.schema.js'
test('validates thresholds, report layouts and typed external evidence', () => {
  expect(reportingSchema.parse({}).entropyShare).toBe(0.8)
  expect(reportingSchema.safeParse({ cochangeMaxFiles: 5000 }).success).toBe(
    false,
  )
  expect(
    reportingSchema.safeParse({
      views: [
        { name: 'Ops', description: 'Review changes', panels: ['matrix'] },
      ],
    }).success,
  ).toBe(true)
  expect(
    evidenceSchema.safeParse([{ kind: 'task', commit: 'x' }]).success,
  ).toBe(false)
  expect(experimentSchema.safeParse({ results: [] }).success).toBe(false)
})
