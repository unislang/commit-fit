/** @file Validate inputs for acceptance scoring. */

import { z } from 'zod'

export const scoreAcceptanceInputsSchema = z.strictObject({
  changed: z.boolean(),
  completed: z.boolean(),
  passed: z.boolean(),
})
