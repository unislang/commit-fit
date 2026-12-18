/** @file Test automation report validation. */

import { test, expect } from 'vitest'
import { automationSchema } from './automation.js'
test('keeps unavailable metadata distinct from an empty list', () => {
  expect(
    automationSchema.parse({
      workflows: [],
      dependabot: [],
      comparison: { captured: 'today', keys: null },
    }).comparison?.keys,
  ).toBeNull()
})
