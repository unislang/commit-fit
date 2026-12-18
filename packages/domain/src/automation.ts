/** @file Describe tracked automation paths and optional secret freshness comparisons. */

import { z } from 'zod'
export const automationSchema = z.object({
  workflows: z.array(z.string()),
  dependabot: z.array(z.string()),
  comparison: z
    .object({
      captured: z.string(),
      keys: z
        .array(
          z.object({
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
          }),
        )
        .nullable(),
    })
    .optional(),
})
export type Automation = z.infer<typeof automationSchema>
