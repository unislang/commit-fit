/** @file Validate inputs for agent implementation. */

import { z } from 'zod'

export const implementTaskInputsSchema = z.strictObject({
  variant: z.enum(['baseline', 'candidate']),
})

export type Variant = z.infer<typeof implementTaskInputsSchema>['variant']
