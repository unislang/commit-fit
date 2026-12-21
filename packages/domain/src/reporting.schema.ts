/** @file Validate report views, panels and analysis settings used in the browser. */

import { matchedRounds } from './matched-rounds.js'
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
export const outcomePolicySchema = z
  .strictObject({
    window: minimum.min(5).max(200).default(30),
    minimumHistory: minimum.min(3).default(5),
    minimumTrials: minimum.min(2).default(3),
    minimumWrites: minimum.min(2).optional(),
    artifactPaths: z.array(name).default([]),
  })
  .refine(
    (policy) => policy.minimumHistory <= policy.window,
    'History minimum exceeds the comparison window',
  )
export type OutcomePolicy = z.infer<typeof outcomePolicySchema>
const contributorPolicy = z.strictObject({
  minimumChanges: minimum.min(2).default(5),
  followupDays: minimum.max(3650).default(30),
  excludeAuthors: z.array(name).default([]),
})
export const contributorDefaults = contributorPolicy.parse({})
const rate = z.number().min(0).lt(100)
const gradingSchema = z.strictObject({
  version: z.literal(1).default(1),
  windowDays: minimum.max(3650).default(90),
  minimumChanges: minimum.min(2).default(5),
  minimumShare: z.number().positive().max(1).default(0.5),
  maximumRates: z
    .tuple([rate, rate, rate])
    .refine(
      ([a, b, c]) => a < b && b < c,
      'Expected increasing A, B and C percentage limits',
    )
    .default([5, 15, 30]),
  documentationTags: z.array(name).default(['API contract']),
  criticalStatuses: z.array(name).min(1).default(['confirmed-critical']),
})
export const gradingDefaults = gradingSchema.parse({})
export type GradingPolicy = z.infer<typeof gradingSchema>
export const reportingSchema = z.strictObject({
  grading: gradingSchema.optional(),
  contributors: contributorPolicy.optional(),
  outcomes: outcomePolicySchema.optional(),
  frequentChanges: minimum.default(5),
  functionComplexity: minimum.default(10),
  entropyFiles: minimum.min(2).default(5),
  entropyShare: z.number().min(0).max(1).default(0.8),
  couplingNeighbors: minimum.min(2).default(4),
  cochangeMinimum: minimum.default(2),
  cochangePairBudget: minimum.default(500000),
  qualityStatuses: z.array(name).min(1).optional(),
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
const measurement = z.strictObject({ before: count, after: count })
const percent = z.number().min(0).max(100)
const qualityMeasurements = z.strictObject({
  coverage: z.strictObject({ before: percent, after: percent }).optional(),
  assertions: measurement.optional(),
  mutationScore: z.strictObject({ before: percent, after: percent }).optional(),
  singleUseAbstractions: measurement.optional(),
  dependencyCycles: measurement.optional(),
  boundaryViolations: measurement.optional(),
  verifiedBehaviors: measurement.optional(),
})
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
    'quality',
  ]),
  source: name,
  measurements: qualityMeasurements.optional(),
  label: name,
  status: name,
  date: z.iso.datetime({ offset: true }),
})
export type Evidence = z.infer<typeof eventSchema>
export const evidenceSchema = z.array(eventSchema)
// Whitelist metrics. Replay reports also contain source code and proposed edits.
export const writesSchema = z.array(
  z.object({ slot: count, changed: z.boolean() }),
)
export type Writes = z.infer<typeof writesSchema>
const trial = z.object({
  completed: z.boolean().optional(),
  passed: z.boolean().optional(),
  changed: z.boolean().optional(),
  writes: writesSchema.optional(),
  variant: z.enum(['baseline', 'candidate']),
  acceptance: z.union([z.literal(0), z.literal(1)]),
  modelCalls: count,
  toolCalls: count,
  tokens: count.nullable(),
  inputTokens: count.optional(),
  outputTokens: count.optional(),
  measuredPaths: z.array(z.string().min(1)).optional(),
  elapsedMs: count,
  complexity: count.nullable(),
  referenceMatch: z.number().min(0).max(1),
  tools: z.record(z.string(), count),
  failures: z.array(name),
})
/**
 * Compare the reported score with the available inputs of the acceptance scorer.
 * Legacy records can omit checks, so only conclusive contradictions invalidate a trial.
 * @param record - One baseline or candidate trial.
 * @param oracle - Task acceptance rule.
 * @returns Whether the supplied evidence permits the reported score.
 */
function consistentTrial(
  record: z.infer<typeof trial>,
  oracle: 'docker' | 'exact-reference',
) {
  const passed =
    oracle === 'exact-reference' ? record.referenceMatch === 1 : record.passed
  if (record.passed !== undefined && record.passed !== passed) return false
  const checks = [record.completed, record.changed, passed]
  if (checks.includes(false)) return record.acceptance === 0
  return checks.includes(undefined) || record.acceptance === 1
}
export const experimentSchema = z
  .object({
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
          commits: z.array(name).min(1),
          promptHash: name.optional(),
          checkHash: name.optional(),
          oracle: z.enum(['docker', 'exact-reference']),
          trials: z
            .array(trial)
            .min(2)
            .refine(
              matchedRounds,
              'Each replay round must have one baseline and one candidate',
            ),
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
  .superRefine(({ results }, context) => {
    for (const [index, task] of results.entries()) {
      for (const [position, record] of task.trials.entries()) {
        if (!consistentTrial(record, task.oracle)) {
          context.addIssue({
            code: 'custom',
            path: ['results', index, 'trials', position],
            message:
              'Trial contradicts completion, change or acceptance evidence for ' +
              task.id,
          })
        }
      }
    }
  })
export type Experiment = z.infer<typeof experimentSchema>
