/** @file Test validated trial results. */

import { expect, test } from 'vitest'
import { resultSchema } from './trial.schema.js'
test('the public trial result includes scores and preserves the acceptance evidence', () => {
  expect(resultSchema.shape).toHaveProperty('acceptance')
  expect(resultSchema.shape).toHaveProperty('complexityDelta')
  expect(resultSchema.shape).toHaveProperty('passed')
  expect(resultSchema.shape).toHaveProperty('changed')
})
