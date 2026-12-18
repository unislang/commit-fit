/** @file Test score-acceptance result validation. */

import { expect, test } from 'vitest'
import { scoreAcceptanceOutputsSchema } from './outputs.schema.js'
test('score-acceptance rejects out-of-range results', () => {
  const output = { acceptance: 0 }
  expect(scoreAcceptanceOutputsSchema.parse(output)).toEqual(output)
  expect(
    scoreAcceptanceOutputsSchema.safeParse({ ...output, acceptance: -1 })
      .success,
  ).toBe(false)
})
