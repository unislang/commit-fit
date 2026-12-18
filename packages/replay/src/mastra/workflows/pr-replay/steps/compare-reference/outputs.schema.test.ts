/** @file Test compare-reference result validation. */

import { expect, test } from 'vitest'
import { compareReferenceOutputsSchema } from './outputs.schema.js'
test('compare-reference rejects out-of-range results', () => {
  const output = { referenceMatch: 0.5 }
  expect(compareReferenceOutputsSchema.parse(output)).toEqual(output)
  expect(
    compareReferenceOutputsSchema.safeParse({ ...output, referenceMatch: -1 })
      .success,
  ).toBe(false)
})
