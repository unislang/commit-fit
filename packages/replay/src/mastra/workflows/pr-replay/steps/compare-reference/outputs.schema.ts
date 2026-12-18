/** @file Validate outputs from reference comparison. */

import { z } from 'zod'
export const compareReferenceOutputsSchema = z.strictObject({
  referenceMatch: z.number().min(0).max(1),
})
