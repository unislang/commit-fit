/** @file Validate outputs from implementation verification. */

import { z } from 'zod'
export const verifyImplementationOutputsSchema = z.strictObject({
  passed: z.boolean(),
})
