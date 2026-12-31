/** @file Compare cyclomatic complexity and structural observations across source revisions. */

import { structure, growth, type Measurement } from './structure.js'
import { babelAdapter, functionLabel } from './babel-binding.js'
import { functionNames } from './function-names.js'
import { measureSelected, type Comparer } from './complexity-measure.js'
import { parse, type ParserPlugin } from '@babel/parser'
import * as ast from '@babel/types'
import { Minimatch } from 'minimatch'
import {
  defaults,
  isScriptSyntax,
  patternEntries,
  patternIds,
  type Commit,
  type Complexity,
  type ComplexitySettings,
  type GrammarSyntax,
  type PatternId,
  type ScriptSyntax,
  type SourcePair,
  type Syntax,
  type ChangedFile,
  type FunctionComplexity,
} from '@commit-fit/domain'

const decisions = new Set<string>([
  'IfStatement',
  'ConditionalExpression',
  'ForStatement',
  'ForOfStatement',
  'ForInStatement',
  'WhileStatement',
  'DoWhileStatement',
  'CatchClause',
  'LogicalExpression',
  'AssignmentPattern',
])

const plugins: Record<ScriptSyntax, ParserPlugin[]> = {
  js: [],
  jsx: ['jsx'],
  ts: ['typescript'],
  tsx: ['typescript', 'jsx'],
}

/**
 * Parse one module using the repository's configured dialect.
 * @param source - Committed source text.
 * @param syntax - JS or TS dialect with optional JSX support.
 * @returns Babel syntax tree for structural and import analysis.
 * @throws If the source is invalid for this dialect.
 */
export function parseModule(source: string, syntax: ScriptSyntax) {
  return parse(source, {
    sourceType: 'unambiguous',
    allowReturnOutsideFunction: true,
    plugins: plugins[syntax],
  })
}

const shortCircuits = new Set(['&&=', '||=', '??='])

/**
 * Recognize a switch case with a test, which the default case lacks.
 * @param node - Current syntax node.
 * @returns Whether the node is a tested case.
 */
function isTestedCase(node: ast.Node) {
  return ast.isSwitchCase(node) && node.test !== null
}

/**
 * Recognize an assignment that only runs for some left-hand values.
 * @param node - Current syntax node.
 * @returns Whether the node is a logical assignment.
 */
function isLogicalAssignment(node: ast.Node) {
  return ast.isAssignmentExpression(node) && shortCircuits.has(node.operator)
}

/**
 * Recognize the link of an optional chain that carries the `?.` token.
 * @param node - Current syntax node.
 * @returns Whether the node short-circuits on a nullish receiver.
 */
function isOptionalLink(node: ast.Node) {
  return (
    (ast.isOptionalMemberExpression(node) ||
      ast.isOptionalCallExpression(node)) &&
    node.optional
  )
}

const decisionTests: readonly ((node: ast.Node) => boolean)[] = [
  (node) => decisions.has(node.type),
  isTestedCase,
  isLogicalAssignment,
  isOptionalLink,
]

/**
 * Check whether a node adds a path through its function.
 * @param node - Current syntax node.
 * @returns Whether the node counts towards cyclomatic complexity.
 */
function isDecision(node: ast.Node) {
  return decisionTests.some((test) => test(node))
}

/**
 * Add one decision to a scope's score.
 * @param scores - Scores keyed by function identifier.
 * @param scope - Identifier of the enclosing function.
 */
function countDecision(scores: Map<string, number>, scope: string) {
  scores.set(scope, (scores.get(scope) ?? 1) + 1)
}

/**
 * Read the node that directly encloses the one being visited.
 * @param ancestors - Enclosing nodes supplied by Babel.
 * @returns The parent node, or undefined at the root.
 */
function parentOf(ancestors: ast.TraversalAncestors) {
  return ancestors.at(-1)?.node
}

/**
 * Parse a single source version and measure functions in lexical scope.
 * @param source - File contents.
 * @param syntax - Selected parser dialect.
 * @param policy - Structural analysis and documentation settings.
 * @returns Function scores and structural measurements.
 * @throws If parsing or tree traversal fails.
 */
function snapshot(
  source: string,
  syntax: ScriptSyntax,
  policy: ComplexitySettings,
) {
  const tree = parseModule(source, syntax)
  const shape = structure(babelAdapter(policy.documentation), patternEntries)
  const scores = new Map<string, number>()
  const names = functionNames()
  ast.traverse(tree, {
    /**
     * Track function identity and decisions while entering the syntax tree.
     * @param node - Current syntax node.
     * @param ancestors - Enclosing nodes supplied by Babel.
     * @throws If structural analysis requires an unavailable location.
     */
    enter(node, ancestors) {
      if (ast.isFunction(node))
        scores.set(names.enter(functionLabel(node, parentOf(ancestors))), 1)
      shape.enter(node, names.current(), ancestors)
      if (isDecision(node)) countDecision(scores, names.current())
    },
    /**
     * Restore the enclosing scope after visiting a node.
     * @param node - Node whose children were visited.
     * @param ancestors - Enclosing nodes supplied by Babel.
     */
    exit(node, ancestors) {
      shape.exit(node, ancestors)
      if (ast.isFunction(node)) names.leave()
    },
  })
  return { scores, shape }
}

/** Function scores and pattern measurements of one source version. */
export type Snapshot = {
  scores: ReadonlyMap<string, number>
  shape: { measurements: ReadonlyMap<string, Measurement<PatternId>> }
}

/** Score and measure one source version of a language Babel does not parse. */
export type GrammarSnapshot = (
  source: string,
  syntax: GrammarSyntax,
  policy: ComplexitySettings,
) => Snapshot

/**
 * Compare function scores and structure across both sides of an edit.
 * @param pair - Original and updated source.
 * @param syntax - Parser dialect.
 * @param policy - Thresholds for structural observations.
 * @returns Per-function changes and aggregate complexity.
 * @throws If either version cannot be parsed.
 */
export function compareComplexity(
  pair: SourcePair,
  syntax: ScriptSyntax,
  policy: ComplexitySettings = defaults.analysis.complexity,
): Complexity {
  return compareSnapshots(
    snapshot(pair.before, syntax, policy),
    snapshot(pair.after, syntax, policy),
    policy,
  )
}

/**
 * Sum the complexity contributions for one file revision.
 * @param values - Function scores for the revision.
 * @returns Total measured complexity.
 */
function total(values: ReadonlyMap<string, number>) {
  return [...values.values()].reduce((a, b) => a + b, 0)
}

/**
 * Describe how one function's score changed, treating absence as zero.
 * @param name - Function identifier.
 * @param left - Scores of the original version.
 * @param right - Scores of the updated version.
 * @returns The function's score on each side and their difference.
 */
function scoreChange(
  name: string,
  left: ReadonlyMap<string, number>,
  right: ReadonlyMap<string, number>,
): FunctionComplexity {
  const before = left.get(name) ?? 0
  const after = right.get(name) ?? 0
  return { name, before, after, delta: after - before }
}

/**
 * Compare the scores and structure of two measured versions of a file.
 * @param left - Original version.
 * @param right - Updated version.
 * @param policy - Thresholds for structural observations.
 * @returns Per-function changes and aggregate complexity.
 */
export function compareSnapshots(
  left: Snapshot,
  right: Snapshot,
  policy: ComplexitySettings,
): Complexity {
  const before = total(left.scores)
  const after = total(right.scores)
  const names = new Set([...left.scores.keys(), ...right.scores.keys()])
  const functions = Array.from(names, (name) =>
    scoreChange(name, left.scores, right.scores),
  ).filter((fn) => fn.delta !== 0)
  const observations = growth(left.shape, right.shape, policy)
  return {
    before,
    after,
    delta: after - before,
    functions,
    ...(observations.length ? { observations } : {}),
  }
}

const measurementRules = new Set<string>(['Complexity increase', ...patternIds])

/**
 * Choose how to compare a file's two versions in one language.
 * @param syntax - Language selected by a complexity rule.
 * @param policy - Thresholds and documentation mode.
 * @param grammars - Scorer for languages Babel does not parse, if loaded.
 * @returns A comparison, or undefined when no parser is available.
 */
function comparerFor(
  syntax: Syntax,
  policy: ComplexitySettings,
  grammars: GrammarSnapshot | undefined,
): Comparer | undefined {
  if (isScriptSyntax(syntax))
    return (pair) => compareComplexity(pair, syntax, policy)
  if (!grammars) return undefined
  return (pair) =>
    compareSnapshots(
      grammars(pair.before, syntax, policy),
      grammars(pair.after, syntax, policy),
      policy,
    )
}

type Globs = ReadonlyMap<string, Minimatch>

/**
 * Compile every language and exclusion glob of a policy once.
 * @param policy - Language rules and exclusions.
 * @returns Compiled matcher for each configured glob.
 */
function compileGlobs(policy: ComplexitySettings): Globs {
  return new Map(
    [...policy.languages.map((l) => l.match), ...policy.exclude].map((glob) => [
      glob,
      new Minimatch(glob, {
        platform: 'linux',
        dot: true,
        nocase: true,
        nonegate: true,
      }),
    ]),
  )
}

/**
 * Check whether a file is skipped before any language rule applies.
 * @param file - Changed file.
 * @param policy - Configured exclusions.
 * @param matches - Test of this file against a configured glob.
 * @returns True for binary, excluded or unsafely named files.
 */
function isExcluded(
  file: ChangedFile,
  policy: ComplexitySettings,
  matches: (glob: string) => boolean,
) {
  return file.binary || file.path.includes('\n') || policy.exclude.some(matches)
}

/**
 * Choose the comparison for one file from the first matching language rule.
 * @param file - Changed file.
 * @param policy - Language rules, exclusions and thresholds.
 * @param globs - Compiled matcher for each configured glob.
 * @param grammars - Scorer for languages Babel does not parse, if loaded.
 * @returns A comparison, or undefined when the file is not measured.
 */
function fileComparer(
  file: ChangedFile,
  policy: ComplexitySettings,
  globs: Globs,
  grammars: GrammarSnapshot | undefined,
) {
  /**
   * Check the current file against a precompiled pattern.
   * @param glob - Configured path glob.
   * @returns Whether the glob matches this file.
   */
  const matches = (glob: string) => globs.get(glob)?.match(file.path) === true
  const language = policy.languages.find((rule) => matches(rule.match))
  if (!language || isExcluded(file, policy, matches)) return undefined
  return comparerFor(language.syntax, policy, grammars)
}

/**
 * Pick the files to measure and how, marking the rest as unmeasured.
 * @param files - Changed files, updated in place with exclusion reasons.
 * @param policy - Language rules, exclusions and thresholds.
 * @param grammars - Scorer for languages Babel does not parse, if loaded.
 * @returns A comparison for each selected path, in file order.
 */
function selectFiles(
  files: ChangedFile[],
  policy: ComplexitySettings,
  grammars: GrammarSnapshot | undefined,
) {
  const selected = new Map<string, Comparer>()
  const globs = compileGlobs(policy)
  for (const file of files) {
    const compare = fileComparer(file, policy, globs, grammars)
    if (compare) selected.set(file.path, compare)
    else file.unmeasured = 'Excluded, binary or unsupported'
  }
  return selected
}

/**
 * Copy a commit without its earlier measurements and measurement findings.
 * @param input - Commit to evaluate.
 * @returns A fresh commit whose files and findings can be updated.
 */
function unmeasured(input: Readonly<Commit>) {
  const files = input.files.map((original) => {
    const file = { ...original }
    delete file.complexity
    delete file.unmeasured
    return file
  })
  const findings = input.findings.filter((f) => !measurementRules.has(f.rule))
  const commit: Commit = { ...input, files, findings }
  delete commit.complexity
  return commit
}

/**
 * Reject a batch size that cannot bound source requests.
 * @param size - Configured number of files per request.
 * @throws When the size is not a positive safe integer.
 */
function requireBatchSize(size: number) {
  if (!Number.isSafeInteger(size) || size < 1)
    throw new RangeError('Expected a positive complexity batch size')
}

/**
 * Replace prior measurements and generated findings without mutating the supplied commit.
 * @param input - Commit to evaluate.
 * @param load - Batch reader for before and after sources.
 * @param policy - Language, size, batching and review policy.
 * @param grammars - Scorer for languages Babel does not parse. Without one,
 * files in those languages are recorded as unsupported.
 * @returns A new commit recording scores and reasons for gaps.
 * @throws For invalid batch sizes, source reader failures or unexpected parser errors.
 */
export function measureComplexity(
  input: Readonly<Commit>,
  load: (paths: string[]) => Map<string, SourcePair>,
  policy: ComplexitySettings = defaults.analysis.complexity,
  grammars?: GrammarSnapshot,
) {
  const commit = unmeasured(input)
  if (!policy.enabled) return commit
  requireBatchSize(policy.batchFiles)
  const selected = selectFiles(commit.files, policy, grammars)
  return measureSelected(commit, selected, load, policy)
}
