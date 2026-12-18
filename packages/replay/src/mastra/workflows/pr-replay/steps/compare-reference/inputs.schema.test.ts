/** @file Test compare-reference input validation. */

import { expect, test } from 'vitest'
import { compareReferenceInputsSchema } from './inputs.schema.js'
test('compare-reference accepts only its declared inputs', () => {
  const input = { edits: [] }
  expect(compareReferenceInputsSchema.parse(input)).toEqual(input)
  expect(
    compareReferenceInputsSchema.safeParse({ ...input, reference: 'private' })
      .success,
  ).toBe(false)
})
