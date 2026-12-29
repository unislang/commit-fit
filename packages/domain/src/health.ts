/** @file Define diagnostic observations, policy rules and versioned health checkpoints. */

import { z } from 'zod'
const id = z.string().regex(/^[a-z][a-z0-9.-]*$/)
const text = z.string().trim().min(1)
const condition = z.strictObject({
  fact: id,
  operator: z.enum([
    'equal',
    'notEqual',
    'lessThan',
    'lessThanInclusive',
    'greaterThan',
    'greaterThanInclusive',
  ]),
  value: z.number(),
})
const tests = z.array(condition).min(1)
const rule = z.strictObject({
  id,
  title: text,
  severity: z.enum(['medium', 'high']),
  action: text,
  conditions: z.union([
    z.strictObject({ all: tests }),
    z.strictObject({ any: tests }),
  ]),
})
/**
 * Build a default rule from one numeric observation.
 * @param fact - Diagnostic identifier.
 * @param title - Human-readable check label.
 * @param value - Threshold triggering review.
 * @param action - Suggested follow-up.
 * @returns A rule definition for the health policy.
 */
const threshold = (
  fact: string,
  title: string,
  value: number,
  action: string,
): z.infer<typeof rule> => ({
  id: fact,
  title,
  action,
  severity: 'medium',
  conditions: { all: [{ fact, operator: 'greaterThan', value }] },
})
export const healthPolicy = z.strictObject({
  failOn: z.enum(['medium', 'high']).optional(),
  rules: z
    .array(rule)
    .refine(
      (list) => new Set(list.map((r) => r.id)).size === list.length,
      'Duplicate health rule',
    )
    .default([
      threshold(
        'older-dependabot-keys',
        'Dependabot key review',
        0,
        'Verify whether the matching credentials should rotate together. Check recent Dependabot runs before making changes.',
      ),
      threshold(
        'days-since-change',
        'Activity gap',
        90,
        'Verify whether maintenance is still expected for this repository.',
      ),
      threshold(
        'high-priority',
        'High-priority changes',
        0,
        'Review the flagged changes and check for follow-up fixes.',
      ),
      threshold(
        'complexity-rise',
        'Function complexity growth',
        4,
        'Inspect the largest increase and consider extracting decisions.',
      ),
      threshold(
        'manifest-gaps',
        'Incomplete project inventory',
        0,
        'Check manifest format and dependency discovery settings.',
      ),
      threshold(
        'license-gaps',
        'Missing license information',
        0,
        'Check upstream license declarations before release.',
      ),
      threshold(
        'multiple-versions',
        'Multiple dependency versions',
        0,
        'Verify compatibility before consolidating versions.',
      ),
    ]),
})
export type HealthSettings = z.infer<typeof healthPolicy>
export const observationSchema = z.object({
  value: z.number().nullable(),
  examples: z
    .array(z.object({ label: text, commit: z.string().optional() }))
    .default([]),
})
export type HealthObservation = z.infer<typeof observationSchema>
export type HealthObservations = Record<string, HealthObservation>
const checkStatus = z.enum(['review', 'clear', 'unknown'])
export type CheckStatus = z.infer<typeof checkStatus>
export const checkSchema = rule.extend({
  status: checkStatus,
  observations: z.record(id, observationSchema),
})
export type Check = z.infer<typeof checkSchema>
export const checkSummary = checkSchema.pick({
  id: true,
  title: true,
  status: true,
  severity: true,
})
const statusChange = z.object({
  id,
  title: text,
  from: checkStatus,
  to: checkStatus,
})
export type StatusChange = z.infer<typeof statusChange>
export const healthChangeSchema = z.object({
  previousHead: text,
  previousScan: text,
  changes: z.array(statusChange),
})
export type HealthChange = z.infer<typeof healthChangeSchema>
export type ObservationResult = z.input<typeof observationSchema>
