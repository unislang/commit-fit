/** @file Register each structural code pattern under its persisted identifier, in traversal order. */

import { z } from 'zod'
import type { Pattern, PatternText } from './pattern-schema.js'
import { longMethod } from './patterns/long-method.js'
import { longParameterList } from './patterns/long-parameter-list.js'
import { loopNesting } from './patterns/loop-nesting.js'
import { missingFunctionDocumentation } from './patterns/missing-function-documentation.js'
import { nestedConditionals } from './patterns/nested-conditionals.js'
import { switchStatements } from './patterns/switch-statements.js'
import { conditionalCascade } from './patterns/conditional-cascade.js'
import type { ComplexitySettings } from './settings.js'

/**
 * Persisted pattern identifiers, stored in reports as observation kinds and
 * finding rules. Keep them stable: append new ones, never rename or reorder.
 * Order is the order a traversal records them.
 */
export const patternIds = [
  'Long Parameter List',
  'Missing function documentation',
  'Long Method',
  'Loop nesting',
  'Nested conditionals',
  'Switch Statements',
  'Conditional cascade',
] as const
export const patternIdSchema = z.enum(patternIds)
export type PatternId = z.infer<typeof patternIdSchema>

const definitions = {
  'Long Parameter List': longParameterList,
  'Missing function documentation': missingFunctionDocumentation,
  'Long Method': longMethod,
  'Loop nesting': loopNesting,
  'Nested conditionals': nestedConditionals,
  'Switch Statements': switchStatements,
  'Conditional cascade': conditionalCascade,
} satisfies Record<PatternId, Pattern>

/** Structural patterns by persisted identifier. */
export const patterns: Readonly<Record<PatternId, Pattern>> = definitions

/** Patterns as ordered entries, the form a traversal evaluates. */
export const patternEntries = patternIds.map(
  (id) => [id, definitions[id]] as const,
)

const lookup = new Map<string, Pattern>(Object.entries(definitions))

/**
 * Look up a pattern by a rule name that may come from any finding source.
 * @param id - Observation kind or finding rule.
 * @returns The pattern, or undefined for rules that are not structural patterns.
 */
export function findPattern(id: string): Pattern | undefined {
  return lookup.get(id)
}

/**
 * Resolve the inclusive reporting threshold for a pattern under a policy.
 * @param pattern - Pattern whose threshold to read.
 * @param policy - Configured complexity settings.
 * @returns Minimum measured value that reports the pattern.
 */
export function thresholdOf(pattern: Pattern, policy: ComplexitySettings) {
  const { threshold } = pattern
  if ('value' in threshold) return threshold.value
  return policy[threshold.setting] + (threshold.offset ?? 0)
}

/**
 * Read a pattern's reader-facing text in one language.
 * @param pattern - Pattern whose text to read.
 * @param locale - `en` for the source text or `es` for its translation.
 * @returns Summary, remediation hint and advice, and the optional metric and review text.
 */
export function patternText(
  pattern: Pattern,
  locale: 'en' | 'es',
): PatternText {
  if (locale === 'es') return pattern.translations.es
  const { summary, remediation, metric, review } = pattern
  return { summary, ...remediation, metric, review }
}
