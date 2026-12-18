/** @file Test verify-implementation input validation. */

import { expect, test } from 'vitest'
import { verifyImplementationInputsSchema } from './inputs.schema.js'
test('verify-implementation accepts only its declared inputs', () => {
  const input = { edits: [], referenceMatch: 0.9 }
  expect(verifyImplementationInputsSchema.parse(input)).toEqual(input)
  expect(
    verifyImplementationInputsSchema.safeParse({
      ...input,
      reference: 'private',
    }).success,
  ).toBe(false)
})
