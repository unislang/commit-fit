/** @file Test measure-complexity input validation. */

import { expect, test } from 'vitest'
import { measureComplexityInputsSchema } from './inputs.schema.js'
test('measure-complexity accepts only its declared inputs', () => {
  const input = { edits: [] }
  expect(measureComplexityInputsSchema.parse(input)).toEqual(input)
  expect(
    measureComplexityInputsSchema.safeParse({ ...input, reference: 'private' })
      .success,
  ).toBe(false)
})
