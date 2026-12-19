/** @file Validate outputs from agent implementation. */

import { editInputsSchema } from '../../changes.js'
import { writesSchema } from '@commit-fit/domain'
import { z } from 'zod'
import { implementTaskInputsSchema } from './inputs.schema.js'

const count = z.int().nonnegative()
export const implementTaskOutputsSchema = implementTaskInputsSchema.extend({
  changed: z.boolean(),
  completed: z.boolean(),
  tools: z.record(z.string(), count),
  failures: z.array(z.string()),
  modelCalls: count,
  toolCalls: count,
  writes: writesSchema.optional(),
  elapsedMs: count,
  inputTokens: count,
  outputTokens: count,
  tokens: count.nullable(),
  ...editInputsSchema.shape,
})
