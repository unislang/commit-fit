/** @file Validate outputs from acceptance scoring. */

import { z } from 'zod'
export const scoreAcceptanceOutputsSchema = z.strictObject({
  acceptance: z.int().min(0).max(1),
})
