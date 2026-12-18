/** @file Test dependency inventory schemas. */

import { test, expect } from 'vitest'
import { sbomSchema } from './sbom.js'
test('rejects malformed dependency snapshots', () => {
  expect(sbomSchema.safeParse({ packages: [{}] }).success).toBe(false)
})
