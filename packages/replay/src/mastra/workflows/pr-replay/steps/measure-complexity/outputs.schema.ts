/** @file Validate outputs from complexity measurement. */

import { z } from 'zod'
export const measureComplexityOutputsSchema = z.strictObject({
  complexity: z.int().nonnegative().nullable(),
  complexityDelta: z.int().nullable(),
  measuredPaths: z.array(z.string()),
  measuredFiles: z.int().nonnegative(),
})
