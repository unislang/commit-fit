/** @file Describe tracked automation paths and optional secret freshness comparisons. */

import { z } from 'zod'
const secretKey = z.object({
  name: z.string(),
  actions: z.string().optional(),
  dependabot: z.string().optional(),
  state: z.enum([
    'Dependabot older',
    'Actions only',
    'Dependabot only',
    'Same date',
    'Actions older',
  ]),
})
export type SecretKey = z.infer<typeof secretKey>
const secretComparison = z.object({
  captured: z.string(),
  keys: z.array(secretKey).nullable(),
})
export type SecretComparison = z.infer<typeof secretComparison>
export const automationSchema = z.object({
  workflows: z.array(z.string()),
  dependabot: z.array(z.string()),
  comparison: secretComparison.optional(),
})
export type Automation = z.infer<typeof automationSchema>
