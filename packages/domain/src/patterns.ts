/** @file Describe structural code patterns as serializable, language-neutral signatures with remediation metadata. */

import type { Settings } from './settings.js'

type Policy = Settings['analysis']['complexity']

/**
 * Syntax roles shared by every language. A binding maps each role to the node
 * types of one parser, such as Babel `ForStatement` or tree-sitter `for_statement`.
 */
export const syntaxRoles = [
  'function',
  'parameter',
  'loop',
  'conditional',
  'switch',
  'case',
  'documentation',
] as const
export type SyntaxRole = (typeof syntaxRoles)[number]

/** Parser node type names for each role that the parser represents as a node. */
export type SyntaxBinding = Partial<Record<SyntaxRole, readonly string[]>>

/**
 * Reduce matched syntax to one number per scope.
 * - `span`: source lines covered by the anchor node.
 * - `depth`: nesting level of the role inside the enclosing scope.
 * - `count`: direct children of the role on the anchor node.
 * - `missing`: contract elements of the role that the anchor lacks.
 */
export type Measure =
  | { kind: 'span'; unit: 'lines' }
  | { kind: 'depth'; role: SyntaxRole }
  | { kind: 'count'; role: SyntaxRole }
  | { kind: 'missing'; role: SyntaxRole }

/**
 * Locate a pattern without naming a language. The measurement starts at each
 * anchor node and is attributed to the nearest enclosing function, or to the
 * module when no function encloses it.
 */
export type Signature = {
  anchor: SyntaxRole
  scope: 'function'
  measure: Measure
}

type NumericSetting = {
  [K in keyof Policy]-?: Policy[K] extends number ? K : never
}[keyof Policy]

/** Fixed value, or a configured setting plus an optional offset. */
export type Threshold =
  { value: number } | { setting: NumericSetting; offset?: number }

/** One structural pattern: what it matches, when it reports and how to address it. */
export type Pattern = {
  summary: string
  signature: Signature
  threshold: Threshold
  remediation: { hint: string; advice: string }
  /** Label for a before and after chart of the measurement. */
  metric?: string
  /** Reviewer guidance that replaces the default priority rationale. */
  review?: string
}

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
      anchor: 'function',
      scope: 'function',
      measure: { kind: 'count', role: 'parameter' },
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
      anchor: 'function',
      scope: 'function',
      measure: { kind: 'missing', role: 'documentation' },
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
      anchor: 'function',
      scope: 'function',
      measure: { kind: 'span', unit: 'lines' },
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
      anchor: 'loop',
      scope: 'function',
      measure: { kind: 'depth', role: 'loop' },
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
      anchor: 'conditional',
      scope: 'function',
      measure: { kind: 'depth', role: 'conditional' },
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
      anchor: 'switch',
      scope: 'function',
      measure: { kind: 'count', role: 'case' },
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
