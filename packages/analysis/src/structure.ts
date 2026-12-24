/** @file Evaluate language-neutral pattern signatures inside individual function scopes. */

import { functionContract, type Parents } from './function-contract.js'
import { childrenOf, functionOf, roleOf } from './babel-binding.js'
import type * as ast from '@babel/types'
import {
  patternIds,
  patterns,
  thresholdOf,
  type Measure,
  type Observation,
  type Pattern,
  type PatternId,
  type Settings,
  type SyntaxRole,
} from '@commit-fit/domain'

type Policy = Settings['analysis']['complexity']
type Contract = ReturnType<typeof functionContract>
type Catalog = Partial<Readonly<Record<PatternId, Pattern>>>
type Scope = { depths: Map<SyntaxRole, number>; contract?: Contract }
type Anchor = { kind: PatternId; pattern: Pattern; name: string; line: number }
type Measurement = Anchor & { value: number; missing?: Set<string> }

/**
 * Group catalog patterns by the role of their anchor node, keeping catalog order.
 * @param catalog - Patterns to evaluate.
 * @returns Patterns for each anchor role.
 */
function byAnchor(catalog: Catalog) {
  const groups = new Map<SyntaxRole, [PatternId, Pattern][]>()
  for (const kind of patternIds) {
    const pattern = catalog[kind]
    if (!pattern) continue
    const { anchor } = pattern.signature
    groups.set(anchor, [...(groups.get(anchor) ?? []), [kind, pattern]])
  }
  return groups
}

/**
 * Collect the roles whose nesting depth the grouped patterns measure.
 * @param anchored - Patterns grouped by anchor role.
 * @returns Roles that need depth tracking during traversal.
 */
function nestedRoles(anchored: ReturnType<typeof byAnchor>) {
  return new Set(
    [...anchored.values()]
      .flat()
      .flatMap(([, { signature }]) =>
        signature.measure.kind === 'depth' ? [signature.measure.role] : [],
      ),
  )
}

/**
 * Change the nesting depth of a role in one scope.
 * @param scope - Function or module scope.
 * @param role - Role being entered or left.
 * @param delta - One on entry, minus one on exit.
 */
function adjust(scope: Scope, role: SyntaxRole, delta: number) {
  scope.depths.set(role, (scope.depths.get(role) ?? 0) + delta)
}

/**
 * Read the contract of the function that encloses a measurement.
 * @param scope - Current scope.
 * @returns The enclosing function contract.
 * @throws When a parameter or documentation measure is anchored outside a function.
 */
function contractOf(scope: Scope) {
  if (!scope.contract)
    throw Error('Parameter and documentation measures need a function scope')
  return scope.contract
}

/**
 * Evaluate an eager measure at its anchor node.
 * @param measure - Signature measure other than missing elements.
 * @param node - Anchor node.
 * @param loc - Source location of the anchor node.
 * @param scope - Enclosing function or module scope.
 * @returns Measured magnitude.
 */
function read(
  measure: Exclude<Measure, { kind: 'missing' }>,
  node: ast.Node,
  loc: ast.SourceLocation,
  scope: Scope,
) {
  switch (measure.kind) {
    case 'span':
      return loc.end.line - loc.start.line + 1
    case 'depth':
      return scope.depths.get(measure.role) ?? 0
    case 'count':
      return measure.role === 'parameter'
        ? contractOf(scope).count
        : childrenOf(node, measure.role)
  }
}

/**
 * Retain the largest measurement for each function and pattern.
 * @param measurements - Measurements keyed by function name and pattern.
 * @param anchor - Pattern, function name and source line.
 * @param node - Anchor node.
 * @param loc - Source location of the anchor node.
 * @param scope - Enclosing function or module scope.
 */
function track(
  measurements: Map<string, Measurement>,
  anchor: Anchor,
  node: ast.Node,
  loc: ast.SourceLocation,
  scope: Scope,
) {
  const key = JSON.stringify([anchor.name, anchor.kind])
  const { measure } = anchor.pattern.signature
  if (measure.kind === 'missing') {
    const { missing } = contractOf(scope)
    measurements.set(key, {
      ...anchor,
      missing,
      /** Read the final count after visiting nested statements.
       * @returns Number of distinct missing documentation elements.
       */
      get value() {
        return missing.size
      },
    })
    return
  }
  const value = read(measure, node, loc, scope)
  if (value > (measurements.get(key)?.value ?? 0))
    measurements.set(key, { ...anchor, value })
}

/**
 * Create traversal state that measures each pattern signature in a catalog.
 * @param mode - Which function declarations require JSDoc.
 * @param catalog - Patterns to evaluate. Defaults to the shared catalog.
 * @returns Entry and exit visitors plus their accumulated measurements.
 */
export function structure(
  mode: Policy['documentation'] = 'off',
  catalog: Catalog = patterns,
) {
  const anchored = byAnchor(catalog)
  const nested = nestedRoles(anchored)
  const measurements = new Map<string, Measurement>()
  const global: Scope = { depths: new Map() }
  const scopes: Scope[] = []
  /**
   * Update nesting and record anchored patterns on entry to a syntax node.
   * @param node - Node being visited.
   * @param name - Enclosing function identifier.
   * @param parents - Ancestors of the current syntax node.
   * @throws When the parser omits source locations, or a contract measure has no function.
   */
  function enter(node: ast.Node, name: string, parents: Parents = []) {
    const { loc } = node
    if (!loc) throw Error('Parser omitted source locations')
    const role = roleOf(node)
    const fn = functionOf(node)
    if (fn)
      scopes.unshift({
        depths: new Map(),
        contract: functionContract(fn, parents, mode),
      })
    const scope = scopes[0] ?? global
    scope.contract?.observe(node)
    if (role === undefined) return
    if (nested.has(role)) adjust(scope, role, 1)
    const line = loc.start.line
    for (const [kind, pattern] of anchored.get(role) ?? [])
      track(measurements, { kind, pattern, name, line }, node, loc, scope)
  }
  /**
   * Restore nesting depths as traversal unwinds.
   * @param node - Node being left.
   */
  function exit(node: ast.Node) {
    const role = roleOf(node)
    if (role !== undefined && nested.has(role))
      adjust(scopes[0] ?? global, role, -1)
    if (role === 'function') scopes.shift()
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
  const observations: Observation[] = []
  for (const [key, entry] of current.measurements) {
    const { name, line, kind, pattern, value, missing } = entry
    const before = old.measurements.get(key)?.value ?? 0
    const { advice } = pattern.remediation
    if (value > before && value >= thresholdOf(pattern, policy))
      observations.push({
        name,
        line,
        kind,
        before,
        after: value,
        advice: missing
          ? 'Missing ' + [...missing].join(', ') + '. ' + advice
          : advice,
      })
  }
  return observations
}
