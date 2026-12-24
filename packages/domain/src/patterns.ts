/** @file Define each structural code pattern once as a language-neutral signature with remediation metadata. */

import type { Pattern } from './pattern-schema.js'
import type { Settings } from './settings.js'

type Policy = Settings['analysis']['complexity']

/**
 * Persisted pattern identifiers, stored in reports as observation kinds and
 * finding rules. Keep them stable. Order is the order a traversal records them.
 */
export const patternIds = [
  'Long Parameter List',
  'Missing function documentation',
  'Long Method',
  'Loop nesting',
  'Nested conditionals',
  'Switch Statements',
] as const
export type PatternId = (typeof patternIds)[number]

const definitions = {
  'Long Parameter List': {
    summary: 'A function declares more parameters than the configured limit.',
    signature: {
      query: {
        role: 'function',
        capture: 'function',
        children: [
          { role: 'parameter', capture: 'parameter', quantifier: '*' },
        ],
      },
      measure: { kind: 'count', capture: 'parameter' },
    },
    threshold: { setting: 'maxParameters', offset: 1 },
    remediation: {
      hint: 'Introduce Parameter Object',
      advice:
        'Check for related arguments. Introduce Parameter Object for a cohesive group and retain explicit authorization inputs.',
    },
  },
  'Missing function documentation': {
    summary: 'A function lacks required documentation elements.',
    signature: {
      query: {
        role: 'function',
        capture: 'function',
        children: [
          { role: 'documentation', capture: 'documentation', quantifier: '?' },
        ],
      },
      measure: { kind: 'missing', capture: 'documentation' },
    },
    threshold: { value: 1 },
    remediation: {
      hint: 'Document the contract',
      advice:
        'Document the function contract and keep it aligned with the implementation.',
    },
  },
  'Long Method': {
    summary: 'A function spans more source lines than the configured limit.',
    signature: {
      query: { role: 'function', capture: 'function' },
      measure: { kind: 'span', capture: 'function', unit: 'lines' },
    },
    threshold: { setting: 'longMethodLines' },
    remediation: {
      hint: 'Extract Function',
      advice:
        'Look for distinct phases. Try Fowler’s Extract Function on one phase and keep tests for side effects and return values.',
    },
    metric: 'Method length in lines',
    review: 'Check whether the added lines also introduced more decisions.',
  },
  'Loop nesting': {
    summary: 'Loops nest inside other loops within one function.',
    signature: {
      query: { role: 'loop', capture: 'loop' },
      measure: { kind: 'depth', capture: 'loop' },
    },
    threshold: { value: 2 },
    remediation: {
      hint: 'Check O(n × m) · index lookup',
      advice:
        'Check input bounds. Two full scans of n and m items can cost O(n × m), or O(n²) for equal lengths. If matching by key, benchmark an indexed lookup and check duplicate keys and memory cost.',
    },
    metric: 'Nested loop levels',
  },
  'Nested conditionals': {
    summary: 'Conditionals nest deeper than the configured limit.',
    signature: {
      query: { role: 'conditional', capture: 'conditional' },
      measure: { kind: 'depth', capture: 'conditional' },
    },
    threshold: { setting: 'nestedConditions' },
    remediation: {
      hint: 'Guard clauses',
      advice:
        'Try Fowler’s Replace Nested Conditional with Guard Clauses. Check that early exits preserve cleanup and evaluation order.',
    },
    metric: 'Conditional levels',
  },
  'Switch Statements': {
    summary: 'A switch statement has more cases than the configured limit.',
    signature: {
      query: {
        role: 'switch',
        capture: 'switch',
        children: [{ role: 'case', capture: 'case', quantifier: '*' }],
      },
      measure: { kind: 'count', capture: 'case' },
    },
    threshold: { setting: 'switchCases' },
    remediation: {
      hint: 'Consider Strategy',
      advice:
        'For interchangeable algorithms selected by a type code, consider GoF Strategy. Start with Fowler’s Decompose Conditional for a simpler one-off choice.',
    },
    metric: 'Switch cases',
  },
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
export function thresholdOf(pattern: Pattern, policy: Policy) {
  const { threshold } = pattern
  if ('value' in threshold) return threshold.value
  return policy[threshold.setting] + (threshold.offset ?? 0)
}
