/** @file Describe commit evidence, measurements and persisted repository reports. */

import { automationSchema } from './automation.js'
import { checkSchema, healthChangeSchema } from './health.js'
import { z } from 'zod'
import { projectSchema } from './inventory.schema.js'
export const types = [
  'feat',
  'fix',
  'regression',
  'defect',
  'revert',
  'perf',
  'refactor',
  'docs',
  'test',
  'build',
  'ci',
  'style',
  'chore',
  'merge',
] as const
import { rangesSchema } from './settings.js'
import { activitySchema } from './activity.js'
import {
  reportingSchema,
  evidenceSchema,
  experimentSchema,
} from './reporting.schema.js'
const text = z.string()
const count = z.number().int().nonnegative()
const file = z.object({
  path: text,
  added: count,
  deleted: count,
  binary: z.boolean(),
})
const metadata = z.object({
  id: text,
  parents: z.array(text),
  diffUnavailable: z.literal('shallow').optional(),
  name: text,
  email: text,
  date: text,
  committedAt: text.optional(),
  subject: text,
})
export type Patch = z.infer<typeof metadata> & {
  files: z.infer<typeof file>[]
  message: string
  diff: string
}
const finding = z.object({
  location: z
    .object({
      path: text,
      line: count.optional(),
      symbol: text.optional(),
      basis: z.enum(['syntax', 'pattern', 'measurement']),
      test: z.boolean().optional(),
      before: count.optional(),
      after: count.optional(),
    })
    .optional(),
  rule: text,
  detail: text,
  severity: z.enum(['medium', 'high']),
})
const kind = z.enum(['fix', 'revert'])
const change = z.object({ before: count, after: count, delta: z.int() })
const observation = z.object({
  name: text,
  line: count,
  kind: z.enum([
    'Loop nesting',
    'Long Method',
    'Long Parameter List',
    'Missing function documentation',
    'Switch Statements',
    'Nested conditionals',
  ]),
  before: count,
  after: count,
  advice: text,
})
export type Observation = z.infer<typeof observation>
const complexity = change.extend({
  observations: z.array(observation).optional(),
  functions: z.array(change.extend({ name: text })),
})
export type Complexity = z.infer<typeof complexity>
export type SourcePair = { before: string; after: string }
export type Finding = z.infer<typeof finding>
const commit = metadata.extend({
  coauthored: z.boolean().optional(),
  baseline: z.object({ findings: z.array(finding) }).optional(),
  complexity: change.extend({ measured: count }).optional(),
  files: z.array(
    file.extend({
      complexity: complexity.optional(),
      unmeasured: text.optional(),
      ranges: z
        .array(
          z.object({
            oldStart: count,
            newStart: count,
            added: count,
            deleted: count,
          }),
        )
        .default([]),
      folder: text,
      area: text,
      role: z.enum(['source', 'test', 'docs', 'other']).optional(),
      project: text.optional(),
      language: text.optional(),
    }),
  ),
  author: text,
  added: count,
  deleted: count,
  type: z.enum(types),
  tags: z.array(text).optional(),
  managers: z.array(text).optional(),
  tools: z.array(text).optional(),
  libraries: z.array(text).optional(),
  trailers: z.array(text).optional(),
  scope: text,
  feature: text,
  title: text,
  summary: text,
  findings: z.array(finding),
  links: z.array(z.object({ kind, target: text })),
  reviewed: z.enum(['partial', 'full', 'rules']),
})
const profile = z.object({
  author: text,
  name: text,
  count,
  churn: count,
  patterns: z.record(text, count),
  review: z.boolean(),
  signals: z.array(z.object({ id: text, source: text, date: text, kind })),
})
import { sbomSchema } from './sbom.js'
export const reportSchema = z.object({
  reuse: z
    .object({
      commits: count,
      reviews: count,
      analyzed: count,
      requests: count,
    })
    .optional(),
  automation: automationSchema.optional(),
  health: z.array(checkSchema).optional(),
  healthChange: healthChangeSchema.optional(),
  sbom: sbomSchema.optional(),
  portfolioMember: z.boolean().optional(),
  repo: text,
  head: text,
  generated: text,
  activity: activitySchema.optional(),
  projects: z.array(projectSchema).optional(),
  reporting: reportingSchema.optional(),
  evidence: evidenceSchema.optional(),
  experiments: z.array(experimentSchema).optional(),
  revisions: z.array(z.object({ name: text, commit: text })).optional(),
  provider: text,
  ranges: rangesSchema.optional(),
  model: text.optional(),
  commits: z.array(commit),
  profiles: z.array(profile),
})
export type Report = z.infer<typeof reportSchema>
export type Commit = z.infer<typeof commit>
export type Profile = z.infer<typeof profile>
export const reviewSchema = z.object({
  type: z.enum(types.filter((t) => t !== 'merge')),
  description: z.string().min(1).max(120),
  feature: z.string().max(50),
  summary: z.string().min(1).max(900),
  findings: z
    .array(
      finding.omit({ rule: true, location: true }).extend({
        detail: z.string().min(1).max(500),
        category: z.enum(['defect', 'other']).optional(),
      }),
    )
    .max(5),
})
export type Review = z.infer<typeof reviewSchema>
