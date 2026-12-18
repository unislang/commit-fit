/** @file Test verify-implementation result validation. */

import { expect, test } from 'vitest'
import { verifyImplementationOutputsSchema } from './outputs.schema.js'
test('verify-implementation rejects out-of-range results', () => {
  const output = { passed: false }
  expect(verifyImplementationOutputsSchema.parse(output)).toEqual(output)
  expect(
    verifyImplementationOutputsSchema.safeParse({ ...output, passed: -1 })
      .success,
  ).toBe(false)
})
