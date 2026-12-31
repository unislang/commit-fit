/** @file Evaluate language-neutral pattern queries through any parser's syntax adapter. */

import {
  resolveCapture,
  thresholdOf,
  type ComplexitySettings,
  type Measure,
  type Observation,
  type Pattern,
  type SyntaxRole,
} from '@commit-fit/domain'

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
export type Measurement<Id extends string> = Anchor<Id> & {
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

type EagerKind = 'span' | 'depth' | 'count'

const readers: Record<
  EagerKind,
  <Node>(site: Site<Node>, target: SyntaxRole) => number
> = {
  /**
   * Count the source lines the anchor covers.
   * @param site - Anchor node, location, scope, depth and adapter.
   * @returns Number of lines from the first to the last, inclusive.
   */
  span: (site) => site.loc.end.line - site.loc.start.line + 1,
  /**
   * Read how deeply the anchor's role is nested.
   * @param site - Anchor node, location, scope, depth and adapter.
   * @returns Nesting depth, counting the anchor itself.
   */
  depth: (site) => site.depth,
  /**
   * Count the anchor's children that have the captured role.
   * @param site - Anchor node, location, scope, depth and adapter.
   * @param target - Role of the captured node.
   * @returns Number of matching children.
   */
  count: (site, target) => site.adapter.childrenOf(site.node, target),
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
  return readers[measure.kind](site, target)
}

/**
 * Read the magnitude recorded under a key, treating absence as zero.
 * @param measurements - Measurements keyed by function name and pattern.
 * @param key - Function name and pattern key.
 * @returns Recorded value or zero.
 */
function valueAt<Id extends string>(
  measurements: ReadonlyMap<string, Measurement<Id>>,
  key: string,
) {
  return measurements.get(key)?.value ?? 0
}

/**
 * Record a live count of missing contract elements for a function.
 * @param measurements - Measurements keyed by function name and pattern.
 * @param key - Function name and pattern key.
 * @param anchor - Compiled pattern, function name and source line.
 * @param site - Anchor node, location, scope, depth and adapter.
 * @throws When no function encloses the anchor, or the adapter cannot measure the role.
 */
function trackMissing<Id extends string, Node>(
  measurements: Map<string, Measurement<Id>>,
  key: string,
  anchor: Anchor<Id>,
  site: Site<Node>,
) {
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
    trackMissing(measurements, key, anchor, site)
    return
  }
  const value = read(measure, anchor.target, site)
  if (value > valueAt(measurements, key))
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

type Walk<Id extends string, Node, Context> = {
  adapter: SyntaxAdapter<Node, Context>
  anchored: ReadonlyMap<SyntaxRole, readonly Compiled<Id>[]>
  nested: ReadonlySet<SyntaxRole>
  measurements: Map<string, Measurement<Id>>
  global: Scope<Node>
  scopes: Scope<Node>[]
}

/**
 * Read the source lines of a node.
 * @param walk - Traversal state.
 * @param node - Node being visited.
 * @returns First and last line of the node.
 * @throws When the parser omits source locations.
 */
function located<Id extends string, Node, Context>(
  walk: Walk<Id, Node, Context>,
  node: Node,
) {
  const loc = walk.adapter.lines(node)
  if (!loc) throw Error('Parser omitted source locations')
  return loc
}

/**
 * Find the innermost function scope, or the module scope outside any function.
 * @param walk - Traversal state.
 * @returns Scope that owns the node being visited.
 */
function innermost<Id extends string, Node, Context>(
  walk: Walk<Id, Node, Context>,
) {
  return walk.scopes[0] ?? walk.global
}

/**
 * Open a scope when entering a function, then report the node to its contract.
 * @param walk - Traversal state.
 * @param node - Node being visited.
 * @param role - Role of the node, if any.
 * @param context - Parser context the adapter needs for contracts.
 * @returns Scope that owns the node.
 */
function scopeOf<Id extends string, Node, Context>(
  walk: Walk<Id, Node, Context>,
  node: Node,
  role: SyntaxRole | undefined,
  context: Context,
) {
  if (role === 'function')
    walk.scopes.unshift({
      depths: new Map(),
      contract: walk.adapter.contract(node, context),
    })
  const scope = innermost(walk)
  scope.contract?.observe(node)
  return scope
}

/**
 * Deepen the nesting of a role that the patterns measure.
 * @param walk - Traversal state.
 * @param scope - Scope that owns the node being entered.
 * @param role - Role of the node being entered.
 * @returns The new depth, or zero for a role no pattern measures by depth.
 */
function nest<Id extends string, Node, Context>(
  walk: Walk<Id, Node, Context>,
  scope: Scope<Node>,
  role: SyntaxRole,
) {
  return walk.nested.has(role) ? adjust(scope, role, 1) : 0
}

/**
 * Update nesting and record matching patterns on entry to a syntax node.
 * @param walk - Traversal state.
 * @param node - Node being visited.
 * @param name - Enclosing function identifier.
 * @param context - Parser context the adapter needs for contracts, such as ancestors.
 * @throws When the parser omits source locations, or a missing measure cannot be read.
 */
function enterNode<Id extends string, Node, Context>(
  walk: Walk<Id, Node, Context>,
  node: Node,
  name: string,
  context: Context,
) {
  const { adapter, anchored, measurements } = walk
  const loc = located(walk, node)
  const role = adapter.roleOf(node, context)
  const scope = scopeOf(walk, node, role, context)
  if (role === undefined) return
  const depth = nest(walk, scope, role)
  const site = { node, loc, scope, depth, adapter }
  matchAll(measurements, anchored.get(role) ?? [], site, name)
}

/**
 * Restore the nesting depth of a role that the patterns measure.
 * @param walk - Traversal state.
 * @param role - Role of the node being left, if any.
 */
function unnest<Id extends string, Node, Context>(
  walk: Walk<Id, Node, Context>,
  role: SyntaxRole | undefined,
) {
  if (role !== undefined && walk.nested.has(role))
    adjust(innermost(walk), role, -1)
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
  const walk = { adapter, anchored, nested, measurements, global, scopes }
  /**
   * Update nesting and record matching patterns on entry to a syntax node.
   * @param node - Node being visited.
   * @param name - Enclosing function identifier.
   * @param context - Parser context the adapter needs for contracts, such as ancestors.
   * @throws When the parser omits source locations, or a missing measure cannot be read.
   */
  function enter(node: Node, name: string, context: Context) {
    enterNode(walk, node, name, context)
  }
  /**
   * Restore nesting depths as traversal unwinds.
   * @param node - Node being left.
   * @param context - The parser context given on entry to the node.
   */
  function exit(node: Node, context: Context) {
    const role = adapter.roleOf(node, context)
    unnest(walk, role)
    if (role === 'function') scopes.shift()
  }
  return { enter, exit, measurements }
}

type Measured<Id extends string> = {
  measurements: ReadonlyMap<string, Measurement<Id>>
}

/**
 * Check whether a measurement grew and reached its pattern's threshold.
 * @param entry - Current measurement.
 * @param before - Previous magnitude, zero when absent.
 * @param policy - Configured risk thresholds.
 * @returns Whether the measurement is a new or worsened observation.
 */
function worsened<Id extends string>(
  entry: Measurement<Id>,
  before: number,
  policy: ComplexitySettings,
) {
  return (
    entry.value > before && entry.value >= thresholdOf(entry.pattern, policy)
  )
}

/**
 * Compose refactoring guidance, naming any missing contract elements first.
 * @param entry - Current measurement.
 * @returns Advice for the observation.
 */
function adviceFor<Id extends string>(entry: Measurement<Id>) {
  const { advice } = entry.pattern.remediation
  return entry.missing
    ? 'Missing ' + [...entry.missing].join(', ') + '. ' + advice
    : advice
}

/**
 * Identify threshold crossings and increases in structural risk.
 * @param old - Previous measurements.
 * @param current - Current measurements.
 * @param policy - Configured risk thresholds.
 * @returns New or worsened observations with refactoring guidance.
 */
export function growth<Id extends string>(
  old: Measured<Id>,
  current: Measured<Id>,
  policy: ComplexitySettings,
): (Omit<Observation, 'kind'> & { kind: Id })[] {
  return [...current.measurements].flatMap(([key, entry]) => {
    const { name, line, kind, value } = entry
    const before = valueAt(old.measurements, key)
    if (!worsened(entry, before, policy)) return []
    return [
      { name, line, kind, before, after: value, advice: adviceFor(entry) },
    ]
  })
}
