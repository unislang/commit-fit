/** @file Test measure-complexity result validation. */

import { expect, test } from 'vitest'
import { measureComplexityOutputsSchema } from './outputs.schema.js'
test('measure-complexity rejects out-of-range results', () => {
  const output = {
    complexity: 2,
    complexityDelta: -1,
    measuredFiles: 1,
    measuredPaths: ['a'],
  }
  expect(measureComplexityOutputsSchema.parse(output)).toEqual(output)
  expect(
    measureComplexityOutputsSchema.safeParse({ ...output, complexity: -1 })
      .success,
  ).toBe(false)
})
