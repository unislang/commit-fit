/** @file Define the validated metrics passed from a replay workflow to paired evaluation. */

import type { z } from 'zod'
import { implementTaskOutputsSchema } from './steps/implement-task/outputs.schema.js'
import { compareReferenceOutputsSchema } from './steps/compare-reference/outputs.schema.js'
import { scoreAcceptanceOutputsSchema } from './steps/score-acceptance/outputs.schema.js'
import { measureComplexityOutputsSchema } from './steps/measure-complexity/outputs.schema.js'

export const resultSchema = implementTaskOutputsSchema
  .omit({ changed: true })
  .extend({
    ...compareReferenceOutputsSchema.shape,
    ...scoreAcceptanceOutputsSchema.shape,
    ...measureComplexityOutputsSchema.shape,
  })
export type Trial = z.infer<typeof resultSchema> & { evaluationMs: number }
