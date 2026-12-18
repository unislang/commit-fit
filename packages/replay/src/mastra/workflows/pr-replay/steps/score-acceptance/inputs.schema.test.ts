/** @file Test score-acceptance input validation. */

import { expect, test } from 'vitest'
import { scoreAcceptanceInputsSchema } from './inputs.schema.js'
test('score-acceptance accepts only its declared inputs', () => {
  const input = { changed: false, completed: true, passed: true }
  expect(scoreAcceptanceInputsSchema.parse(input)).toEqual(input)
  expect(
    scoreAcceptanceInputsSchema.safeParse({ ...input, reference: 'private' })
      .success,
  ).toBe(false)
})
