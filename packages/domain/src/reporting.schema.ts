/** @file Validate report views, panels and analysis settings used in the browser. */

import { z } from 'zod'
const name = z.string().trim().min(1)
const count = z.int().nonnegative()
const minimum = count.min(1)
const panel = z.enum([
  'priority',
  'ownership',
  'coupling',
  'features',
  'activity',
  'work',
  'entropy',
  'matrix',
  'complexity',
  'security',
  'controls',
  'evidence',
  'experiments',
  'impact',
  'releases',
  'findings',
  'tags',
  'followups',
])
export type Panel = z.infer<typeof panel>
export const viewSchema = z.strictObject({
  name,
  description: name,
  panels: z.array(panel).min(1),
})
export type View = z.infer<typeof viewSchema>
export const reportingSchema = z.strictObject({
  frequentChanges: minimum.default(5),
  functionComplexity: minimum.default(10),
  entropyFiles: minimum.min(2).default(5),
  entropyShare: z.number().min(0).max(1).default(0.8),
  couplingNeighbors: minimum.min(2).default(4),
  cochangeMinimum: minimum.default(2),
  cochangeMaxFiles: minimum.min(2).max(200).default(30),
  riskTags: z
    .array(name)
    .default([
      'Security-sensitive',
      'Node manifest',
      'Maven manifest',
      'Dependency lock',
      'Container',
      'CI',
      'Infrastructure',
      'API contract',
      'Database',
    ]),
  views: z.array(viewSchema).default([]),
})
export type Reporting = z.infer<typeof reportingSchema>
export const eventSchema = z.strictObject({
  commit: name,
  kind: z.enum([
    'incident',
    'deployment',
    'release',
    'security',
    'review',
    'signature',
    'task',
    'agent',
  ]),
  source: name,
  label: name,
  status: name,
  date: z.iso.datetime({ offset: true }),
})
export type Evidence = z.infer<typeof eventSchema>
export const evidenceSchema = z.array(eventSchema)
// Whitelist metrics. Replay reports also contain source code and proposed edits.
const trial = z.object({
  variant: z.enum(['baseline', 'candidate']),
  acceptance: z.union([z.literal(0), z.literal(1)]),
  modelCalls: count,
  toolCalls: count,
  tokens: count.nullable(),
  elapsedMs: count,
  complexity: count.nullable(),
  referenceMatch: z.number().min(0).max(1),
  tools: z.record(z.string(), count),
  failures: z.array(name),
})
export const experimentSchema = z.object({
  pr: name,
  head: name,
  base: name,
  model: name,
  provider: name,
  generated: name,
  baselineHash: name,
  candidateHash: name,
  results: z
    .array(
      z.object({
        id: name,
        commits: z.array(name),
        oracle: z.enum(['docker', 'exact-reference']),
        trials: z.array(trial).min(2),
        summary: z.array(
          z.object({
            metric: name,
            pairs: count,
            wins: count,
            losses: count,
            medianSaved: z.number().nullable(),
            medianPercent: z.number().nullable(),
          }),
        ),
      }),
    )
    .min(1),
})
export type Experiment = z.infer<typeof experimentSchema>
