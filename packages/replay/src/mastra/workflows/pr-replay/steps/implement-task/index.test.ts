/** @file Test implement-task public exports. */

import { expect, test } from 'vitest'
import * as api from './index.js'
import { createImplementTaskStep } from './step.js'
import { implementTaskInputsSchema } from './inputs.schema.js'
import { implementTaskOutputsSchema } from './outputs.schema.js'

test('exports the implement step and its contracts', () => {
  expect(api.createImplementTaskStep).toBe(createImplementTaskStep)
  expect(api.implementTaskInputsSchema).toBe(implementTaskInputsSchema)
  expect(api.implementTaskOutputsSchema).toBe(implementTaskOutputsSchema)
})
