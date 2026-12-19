/** @file Define the validated metrics passed from a replay workflow to paired evaluation. */

import { verifyImplementationOutputsSchema } from './steps/verify-implementation/outputs.schema.js'
import type { z } from 'zod'
import { implementTaskOutputsSchema } from './steps/implement-task/outputs.schema.js'
import { compareReferenceOutputsSchema } from './steps/compare-reference/outputs.schema.js'
import { scoreAcceptanceOutputsSchema } from './steps/score-acceptance/outputs.schema.js'
import { measureComplexityOutputsSchema } from './steps/measure-complexity/outputs.schema.js'

export const resultSchema = implementTaskOutputsSchema.extend({
  ...verifyImplementationOutputsSchema.shape,
  ...compareReferenceOutputsSchema.shape,
  ...scoreAcceptanceOutputsSchema.shape,
  ...measureComplexityOutputsSchema.shape,
})
export type Trial = z.infer<typeof resultSchema> & { evaluationMs: number }
