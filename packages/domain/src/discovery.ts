/** @file Validate host-bound GitHub inventories and repository identity fields. */

import { z } from 'zod'
import { repositoryName } from './settings.js'
const text = z.string().trim().min(1)
export const githubOwner = z.string().regex(/^[a-z0-9][a-z0-9-]*$/i)
export const githubRepositorySchema = z.strictObject({
  id: text,
  ownerId: text,
  name: repositoryName,
  branch: text,
  archived: z.boolean(),
  fork: z.boolean(),
  disabled: z.boolean(),
  private: z.boolean(),
})
export type GithubRepository = z.infer<typeof githubRepositorySchema>
export const githubInventorySchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    hostname: z.hostname().toLowerCase(),
    account: text,
    generated: z.iso.datetime(),
    owners: z.array(githubOwner),
    gaps: z.array(githubOwner),
    repositories: z.array(githubRepositorySchema),
  })
  .refine(
    ({ repositories }) =>
      new Set(repositories.map((r) => r.id)).size === repositories.length,
    'Repeated GitHub repository ID',
  )
export type GithubInventory = z.infer<typeof githubInventorySchema>
