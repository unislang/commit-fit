/** @file Test health rules and checkpoint schemas. */

import { test, expect } from 'vitest'
import { healthPolicy } from './health.js'
test('policies reject duplicate diagnostic IDs and unregistered operator syntax', () => {
  const first = healthPolicy.parse({}).rules[0]
  expect(healthPolicy.safeParse({ rules: [first, first] }).success).toBe(false)
  expect(
    healthPolicy.safeParse({
      rules: [
        {
          ...first,
          conditions: { all: [{ fact: 'a', operator: 'eval', value: 1 }] },
        },
      ],
    }).success,
  ).toBe(false)
})
