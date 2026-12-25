/** @file Validate the source examples that prove a structural pattern reports where it should. */

import { z } from 'zod'
import { thresholdSettings } from './pattern-schema.js'
import { syntaxes } from './syntax.js'

const position = z.int().positive()

/**
 * One source sample and what a scan reports when a change adds it. Each report
 * is the line of the matched node, such as the function, the innermost loop or
 * the switch, and the measured value. An empty list is a no-match example.
 */
export const patternExampleSchema = z.object({
  name: z.string().min(1),
  syntax: z.enum(syntaxes),
  documentation: z.enum(['off', 'exports', 'named']).default('exports'),
  /** Threshold settings that replace the defaults, to keep a sample short. */
  settings: z
    .partialRecord(z.enum(thresholdSettings), z.int().nonnegative())
    .default({}),
  source: z.array(z.string()).min(1),
  reports: z.array(
    z.object({ line: position, value: z.int().nonnegative() }).strict(),
  ),
})
export type PatternExample = z.infer<typeof patternExampleSchema>

/** A pattern's examples, with at least one that reports and one that does not. */
export const patternExamplesSchema = z
  .object({
    pattern: z.string().min(1),
    examples: z.array(patternExampleSchema),
  })
  .superRefine(({ examples }, context) => {
    if (!examples.some((e) => e.reports.length))
      context.addIssue({ code: 'custom', message: 'Add a reporting example' })
    if (!examples.some((e) => !e.reports.length))
      context.addIssue({ code: 'custom', message: 'Add a no-match example' })
  })
export type PatternExamples = z.infer<typeof patternExamplesSchema>

/**
 * Derive the file name prefix for a pattern's definition and examples.
 * @param id - Persisted pattern identifier, such as `Long Parameter List`.
 * @returns Lowercase words joined by hyphens, such as `long-parameter-list`.
 */
export function patternSlug(id: string) {
  return id
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '')
}
