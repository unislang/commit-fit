/** @file Define versioned multi-repository coverage, failure and summary records. */

import { automationSchema } from './automation.js'
import { checkSummary, healthChangeSchema } from './health.js'
import { z } from 'zod'

const count = z.int().nonnegative()
const key = z.string().regex(/^[0-9a-f]{32}$/)
export const snapshotSchema = z.object({
  schemaVersion: z.literal(1),
  identity: key,
  policy: key,
  generated: z.string().min(1),
  head: z.string().min(1),
  checks: z.array(z.object(checkSummary.shape)),
  key: key.optional(),
})
export type Snapshot = z.infer<typeof snapshotSchema>
const target = z.object({ owner: z.string(), name: z.string() })
const issueStage = z.enum(['identity', 'metadata', 'clone', 'analysis'])
export type IssueStage = z.infer<typeof issueStage>
const issue = target.extend({
  stage: issueStage,
  previous: z
    .object({ key, generated: z.string(), head: z.string() })
    .optional(),
})
export type PortfolioIssue = z.infer<typeof issue>
const skippedRepository = target.extend({
  reason: z.enum(['archived', 'fork', 'disabled']),
})
export type SkippedRepository = z.infer<typeof skippedRepository>
const portfolioRepository = z.object({
  automation: automationSchema.omit({ comparison: true }).optional(),
  healthChange: healthChangeSchema.optional(),
  grade: z
    .object({
      letter: z.enum(['A', 'B', 'C', 'D', 'F', 'Unrated']),
      confidence: z.enum(['High', 'Moderate', 'Low']),
      windowDays: z.int().positive(),
      version: z.literal(1),
    })
    .optional(),
  branch: z.string().optional(),
  repositoryId: z.string().optional(),
  dependencies: count.optional(),
  checks: z.array(checkSummary).optional(),
  key,
  owner: z.string(),
  name: z.string(),
  head: z.string(),
  commits: count,
  flagged: count,
  contributors: count,
  lines: count,
  last: z.string().nullable(),
  limited: z.boolean(),
})
export type PortfolioRepository = z.infer<typeof portfolioRepository>
export const portfolioSchema = z.object({
  schemaVersion: z.literal(2).optional(),
  failures: z.array(issue).optional(),
  gaps: z.array(z.string()).optional(),
  skipped: z.array(skippedRepository).optional(),
  inventoryDate: z.string().optional(),
  generated: z.string(),
  repositories: z.array(portfolioRepository),
})
export type Portfolio = z.infer<typeof portfolioSchema>
