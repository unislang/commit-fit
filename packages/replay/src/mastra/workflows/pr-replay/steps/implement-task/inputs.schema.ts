/** @file Validate inputs for agent implementation. */

import { z } from 'zod'

const variant = z.enum(['baseline', 'candidate'])
export type Variant = z.infer<typeof variant>

export const implementTaskInputsSchema = z.strictObject({ variant })
