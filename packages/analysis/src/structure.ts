/** @file Evaluate language-neutral pattern queries inside individual function scopes. */

import { functionContract, type Parents } from './function-contract.js'
import { childrenOf, functionOf, roleOf } from './babel-binding.js'
import type * as ast from '@babel/types'
import {
  resolveCapture,
  thresholdOf,
  type Measure,
  type Observation,
  type Pattern,
  type Settings,
  type SyntaxRole,
} from '@commit-fit/domain'

type Policy = Settings['analysis']['complexity']
type Contract = ReturnType<typeof functionContract>
type Scope = { depths: Map<SyntaxRole, number>; contract?: Contract }
type Site = {
  node: ast.Node
  loc: ast.SourceLocation
  scope: Scope
  /** Nesting depth of the anchor's role, counting the anchor itself. */
  depth: number
}

/** Ordered patterns keyed by the identifier that each observation reports. */
export type Catalog<Id extends string> = readonly (readonly [Id, Pattern])[]

type Compiled<Id extends string> = {
  kind: Id
  pattern: Pattern
  /** Role of the node the measure captures. */
  target: SyntaxRole
  /** Child roles the anchor must have to match. */
  required: readonly SyntaxRole[]
}
type Anchor<Id extends string> = Compiled<Id> & { name: string; line: number }
type Measurement<Id extends string> = Anchor<Id> & {
  value: number
  missing?: Set<string>
}

/**
 * Validate one catalog entry and precompute what traversal needs from its query.
 * @param entry - Pattern identifier and definition.
 * @returns The captured role and the child roles a match requires.
 * @throws When the measure's capture is unknown or misplaced.
 */
function compile<Id extends string>([kind, pattern]: readonly [Id, Pattern]) {
  const resolved = resolveCapture(pattern.signature)
  if ('problem' in resolved) throw Error(kind + ': ' + resolved.problem)
  const required = (pattern.signature.query.children ?? [])
    .filter(({ quantifier }) => quantifier === undefined || quantifier === '+')
    .map(({ role }) => role)
  return { kind, pattern, target: resolved.node.role, required }
}

/**
 * Group compiled patterns by the role of their query root, keeping catalog order.
 * @param catalog - Patterns to evaluate.
 * @returns Compiled patterns for each anchor role.
 * @throws When a pattern's capture is unknown or misplaced.
 */
function byAnchor<Id extends string>(catalog: Catalog<Id>) {
  const groups = new Map<SyntaxRole, Compiled<Id>[]>()
  for (const entry of catalog) {
    const compiled = compile(entry)
    const { role } = compiled.pattern.signature.query
    groups.set(role, [...(groups.get(role) ?? []), compiled])
  }
  return groups
}

/**
 * Collect the roles whose nesting depth the grouped patterns measure.
 * @param anchored - Compiled patterns grouped by anchor role.
 * @returns Roles that need depth tracking during traversal.
 */
function nestedRoles<Id extends string>(
  anchored: ReadonlyMap<SyntaxRole, readonly Compiled<Id>[]>,
) {
  return new Set(
    [...anchored.values()]
      .flat()
      .flatMap(({ pattern, target }) =>
        pattern.signature.measure.kind === 'depth' ? [target] : [],
      ),
  )
}

/**
 * Change the nesting depth of a role in one scope.
 * @param scope - Function or module scope.
 * @param role - Role being entered or left.
 * @param delta - One on entry, minus one on exit.
 * @returns The new depth.
 */
function adjust(scope: Scope, role: SyntaxRole, delta: number) {
  const depth = (scope.depths.get(role) ?? 0) + delta
  scope.depths.set(role, depth)
  return depth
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
 * Count the direct children of the anchor that have a role. Babel keeps
 * parameters on the function contract rather than as role nodes.
 * @param site - Anchor node, location and scope.
 * @param role - Child role to count.
 * @returns Number of matching children.
 * @throws When parameters are counted outside a function.
 */
function childCount(site: Site, role: SyntaxRole) {
  return role === 'parameter'
    ? contractOf(site.scope).count
    : childrenOf(site.node, role)
}

/**
 * Read the contract elements missing from the captured role.
 * @param scope - Enclosing function scope.
 * @param role - Captured role. Babel supports documentation only.
 * @returns Live set of missing elements, filled as traversal continues.
 * @throws When the role is not documentation or no function encloses it.
 */
function missingOf(scope: Scope, role: SyntaxRole) {
  if (role !== 'documentation')
    throw Error('The Babel binding measures missing documentation only')
  return contractOf(scope).missing
}

/**
 * Evaluate an eager measure at its anchor node.
 * @param measure - Signature measure other than missing elements.
 * @param target - Role of the captured node.
 * @param site - Anchor node, location, scope and depth.
 * @returns Measured magnitude.
 * @throws When parameters are counted outside a function.
 */
function read(
  measure: Exclude<Measure, { kind: 'missing' }>,
  target: SyntaxRole,
  site: Site,
) {
  switch (measure.kind) {
    case 'span':
      return site.loc.end.line - site.loc.start.line + 1
    case 'depth':
      return site.depth
    case 'count':
      return childCount(site, target)
  }
}

/**
 * Retain the largest measurement for each function and pattern.
 * @param measurements - Measurements keyed by function name and pattern.
 * @param anchor - Compiled pattern, function name and source line.
 * @param site - Anchor node, location and scope.
 * @throws When a contract measure has no enclosing function.
 */
function track<Id extends string>(
  measurements: Map<string, Measurement<Id>>,
  anchor: Anchor<Id>,
  site: Site,
) {
  const key = JSON.stringify([anchor.name, anchor.kind])
  const { measure } = anchor.pattern.signature
  if (measure.kind === 'missing') {
    const missing = missingOf(site.scope, anchor.target)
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
  const value = read(measure, anchor.target, site)
  if (value > (measurements.get(key)?.value ?? 0))
    measurements.set(key, { ...anchor, value })
}

/**
 * Track every candidate pattern whose required children are present at the anchor.
 * @param measurements - Measurements keyed by function name and pattern.
 * @param candidates - Compiled patterns anchored on the node's role.
 * @param site - Anchor node, location, scope and depth.
 * @param name - Enclosing function identifier.
 * @throws When a contract measure has no enclosing function.
 */
function matchAll<Id extends string>(
  measurements: Map<string, Measurement<Id>>,
  candidates: readonly Compiled<Id>[],
  site: Site,
  name: string,
) {
  const line = site.loc.start.line
  for (const compiled of candidates)
    if (compiled.required.every((child) => childCount(site, child) > 0))
      track(measurements, { ...compiled, name, line }, site)
}

/**
 * Create traversal state that evaluates each pattern query in a catalog.
 * @param mode - Which function declarations require JSDoc.
 * @param catalog - Ordered patterns to evaluate.
 * @returns Entry and exit visitors plus their accumulated measurements.
 * @throws When a pattern's capture is unknown or misplaced.
 */
export function structure<Id extends string>(
  mode: Policy['documentation'],
  catalog: Catalog<Id>,
) {
  const anchored = byAnchor(catalog)
  const nested = nestedRoles(anchored)
  const measurements = new Map<string, Measurement<Id>>()
  const global: Scope = { depths: new Map() }
  const scopes: Scope[] = []
  /**
   * Update nesting and record matching patterns on entry to a syntax node.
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
    const depth = nested.has(role) ? adjust(scope, role, 1) : 0
    const site = { node, loc, scope, depth }
    matchAll(measurements, anchored.get(role) ?? [], site, name)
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
export function growth<Id extends string>(
  old: { measurements: ReadonlyMap<string, Measurement<Id>> },
  current: { measurements: ReadonlyMap<string, Measurement<Id>> },
  policy: Policy,
) {
  const observations: (Omit<Observation, 'kind'> & { kind: Id })[] = []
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
