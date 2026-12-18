/** @file Validate inputs for implementation verification. */

import { z } from 'zod'
import { editInputsSchema } from '../../changes.js'
export const verifyImplementationInputsSchema = editInputsSchema.extend({
  referenceMatch: z.number().min(0).max(1),
})
