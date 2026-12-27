/** @file Evaluate language-neutral pattern queries through any parser's syntax adapter. */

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

/** First and last source lines of a node, as most parsers report them. */
export type Span = { start: { line: number }; end: { line: number } }

/** Contract facts that an adapter reads from one function. */
export type FunctionContract<Node> = {
  /** Record facts from a node inside the function, such as a return. */
  observe(node: Node): void
  /** Live set of contract elements missing for a role, filled during traversal. */
  missing(role: SyntaxRole): Set<string>
}

/** What the evaluator needs from one parser. */
export type SyntaxAdapter<Node, Context> = {
  /** Classify a node. Context lets a parser without parent links tell an
   * `else if` branch from a nested conditional. */
  roleOf(node: Node, context: Context): SyntaxRole | undefined
  childrenOf(node: Node, role: SyntaxRole): number
  lines(node: Node): Span | null | undefined
  contract(node: Node, context: Context): FunctionContract<Node> | undefined
}

type Scope<Node> = {
  depths: Map<SyntaxRole, number>
  contract?: FunctionContract<Node> | undefined
}
type Site<Node> = {
  node: Node
  loc: Span
  scope: Scope<Node>
  /** Nesting depth of the anchor's role, counting the anchor itself. */
  depth: number
  adapter: SyntaxAdapter<Node, never>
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
function adjust<Node>(scope: Scope<Node>, role: SyntaxRole, delta: number) {
  const depth = (scope.depths.get(role) ?? 0) + delta
  scope.depths.set(role, depth)
  return depth
}

/**
 * Read the contract elements missing from the captured role.
 * @param scope - Enclosing function scope.
 * @param role - Captured role.
 * @returns Live set of missing elements, filled as traversal continues.
 * @throws When no function encloses the anchor, or the adapter cannot measure the role.
 */
function missingOf<Node>(scope: Scope<Node>, role: SyntaxRole) {
  if (!scope.contract)
    throw Error('Missing contract measures need a function scope')
  return scope.contract.missing(role)
}

/**
 * Evaluate an eager measure at its anchor node.
 * @param measure - Signature measure other than missing elements.
 * @param target - Role of the captured node.
 * @param site - Anchor node, location, scope, depth and adapter.
 * @returns Measured magnitude.
 */
function read<Node>(
  measure: Exclude<Measure, { kind: 'missing' }>,
  target: SyntaxRole,
  site: Site<Node>,
) {
  switch (measure.kind) {
    case 'span':
      return site.loc.end.line - site.loc.start.line + 1
    case 'depth':
      return site.depth
    case 'count':
      return site.adapter.childrenOf(site.node, target)
  }
}

/**
 * Retain the largest measurement for each function and pattern.
 * @param measurements - Measurements keyed by function name and pattern.
 * @param anchor - Compiled pattern, function name and source line.
 * @param site - Anchor node, location, scope, depth and adapter.
 * @throws When a missing measure has no enclosing function or unsupported role.
 */
function track<Id extends string, Node>(
  measurements: Map<string, Measurement<Id>>,
  anchor: Anchor<Id>,
  site: Site<Node>,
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
 * @param site - Anchor node, location, scope, depth and adapter.
 * @param name - Enclosing function identifier.
 * @throws When a missing measure has no enclosing function or unsupported role.
 */
function matchAll<Id extends string, Node>(
  measurements: Map<string, Measurement<Id>>,
  candidates: readonly Compiled<Id>[],
  site: Site<Node>,
  name: string,
) {
  const line = site.loc.start.line
  const { adapter, node } = site
  for (const compiled of candidates)
    if (compiled.required.every((role) => adapter.childrenOf(node, role) > 0))
      track(measurements, { ...compiled, name, line }, site)
}

/**
 * Create traversal state that evaluates each pattern query in a catalog.
 * @param adapter - Parser adapter that classifies and measures nodes.
 * @param catalog - Ordered patterns to evaluate.
 * @returns Entry and exit visitors plus their accumulated measurements.
 * @throws When a pattern's capture is unknown or misplaced.
 */
export function structure<Id extends string, Node, Context>(
  adapter: SyntaxAdapter<Node, Context>,
  catalog: Catalog<Id>,
) {
  const anchored = byAnchor(catalog)
  const nested = nestedRoles(anchored)
  const measurements = new Map<string, Measurement<Id>>()
  const global: Scope<Node> = { depths: new Map() }
  const scopes: Scope<Node>[] = []
  /**
   * Update nesting and record matching patterns on entry to a syntax node.
   * @param node - Node being visited.
   * @param name - Enclosing function identifier.
   * @param context - Parser context the adapter needs for contracts, such as ancestors.
   * @throws When the parser omits source locations, or a missing measure cannot be read.
   */
  function enter(node: Node, name: string, context: Context) {
    const loc = adapter.lines(node)
    if (!loc) throw Error('Parser omitted source locations')
    const role = adapter.roleOf(node, context)
    if (role === 'function')
      scopes.unshift({
        depths: new Map(),
        contract: adapter.contract(node, context),
      })
    const scope = scopes[0] ?? global
    scope.contract?.observe(node)
    if (role === undefined) return
    const depth = nested.has(role) ? adjust(scope, role, 1) : 0
    const site = { node, loc, scope, depth, adapter }
    matchAll(measurements, anchored.get(role) ?? [], site, name)
  }
  /**
   * Restore nesting depths as traversal unwinds.
   * @param node - Node being left.
   * @param context - The parser context given on entry to the node.
   */
  function exit(node: Node, context: Context) {
    const role = adapter.roleOf(node, context)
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
