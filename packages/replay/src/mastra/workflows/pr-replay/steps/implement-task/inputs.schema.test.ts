/** @file Test implement-task input validation. */

import { expect, test } from 'vitest'
import { implementTaskInputsSchema } from './inputs.schema.js'

test('only the guidance selection can be supplied at run time', () => {
  for (const variant of ['baseline', 'candidate'])
    expect(implementTaskInputsSchema.parse({ variant })).toEqual({ variant })
  expect(implementTaskInputsSchema.safeParse({ variant: 'head' }).success).toBe(
    false,
  )
  expect(
    implementTaskInputsSchema.safeParse({
      variant: 'baseline',
      files: ['secret'],
    }).success,
  ).toBe(false)
})
