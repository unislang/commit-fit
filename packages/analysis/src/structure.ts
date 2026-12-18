/** @file Track structural risk indicators inside individual function scopes. */

import * as ast from '@babel/types'
import type { Observation, Settings } from '@commit-fit/domain'

type Kind = Observation['kind']
type Policy = Settings['analysis']['complexity']
const advice: Record<Kind, string> = {
  'Loop nesting':
    'Check input bounds. Two full scans of n and m items can cost O(n × m), or O(n²) for equal lengths. If matching by key, benchmark an indexed lookup and check duplicate keys and memory cost.',
  'Switch Statements':
    'For interchangeable algorithms selected by a type code, consider GoF Strategy. Start with Fowler’s Decompose Conditional for a simpler one-off choice.',
  'Long Method':
    'Look for distinct phases. Try Fowler’s Extract Function on one phase and keep tests for side effects and return values.',
  'Nested conditionals':
    'Try Fowler’s Replace Nested Conditional with Guard Clauses. Check that early exits preserve cleanup and evaluation order.',
}
/**
 * Create traversal state for structural measurements.
 * @returns Entry and exit visitors plus their accumulated measurements.
 */
export function structure() {
  const measurements = new Map<
    string,
    { kind: Kind; name: string; line: number; value: number }
  >()
  const global = { loops: 0, conditions: 0 }
  const scopes: (typeof global)[] = []
  /**
   * Update nesting and size metrics on entry to a syntax node.
   * @param node - Node being visited.
   * @param name - Enclosing function identifier.
   * @throws When the parser omits source locations.
   */
  function enter(node: ast.Node, name: string) {
    if (!node.loc) throw Error('Parser omitted source locations')
    const line = node.loc.start.line
    /**
     * Retain evidence for a structural observation.
     * @param kind - Metric being measured.
     * @param value - Observed magnitude.
     */
    const record = (kind: Kind, value: number) => {
      const key = JSON.stringify([name, kind])
      if (value > (measurements.get(key)?.value ?? 0))
        measurements.set(key, { kind, value, name, line })
    }
    if (ast.isFunction(node)) {
      scopes.unshift({ loops: 0, conditions: 0 })
      record('Long Method', node.loc.end.line - line + 1)
    }
    const current = scopes[0] ?? global
    if (ast.isLoop(node)) record('Loop nesting', ++current.loops)
    if (ast.isIfStatement(node))
      record('Nested conditionals', ++current.conditions)
    if (ast.isSwitchStatement(node))
      record('Switch Statements', node.cases.length)
  }
  /**
   * Restore nesting depths as traversal unwinds.
   * @param node - Node being left.
   */
  function exit(node: ast.Node) {
    const current = scopes[0] ?? global
    if (ast.isLoop(node)) current.loops--
    if (ast.isIfStatement(node)) current.conditions--
    if (ast.isFunction(node)) scopes.shift()
  }
  return { enter, exit, measurements }
}

/**
 * Identify threshold crossings and increases in structural risk.
 * @param old - Previous measurements.
 * @param current - Current measurements.
 * @param policy - Configured risk thresholds.
 * @returns New or worsened observations with refactoring guidance.
 */
export function growth(
  old: ReturnType<typeof structure>,
  current: ReturnType<typeof structure>,
  policy: Policy,
) {
  const thresholds: Record<Kind, number> = {
    'Long Method': policy.longMethodLines,
    'Switch Statements': policy.switchCases,
    'Nested conditionals': policy.nestedConditions,
    'Loop nesting': 2,
  }
  const observations: Observation[] = []
  for (const [key, { name, line, kind, value }] of current.measurements) {
    const before = old.measurements.get(key)?.value ?? 0
    if (value > before && value >= thresholds[kind])
      observations.push({
        name,
        line,
        kind,
        before,
        after: value,
        advice: advice[kind],
      })
  }
  return observations
}
