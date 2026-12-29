/** @file Compare cyclomatic complexity and structural observations across source revisions. */

import { structure, growth, type Measurement } from './structure.js'
import { babelAdapter, functionLabel } from './babel-binding.js'
import { functionNames } from './function-names.js'
import { parse } from '@babel/parser'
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
    plugins: [
      ...(syntax === 'ts' || syntax === 'tsx' ? ['typescript' as const] : []),
      ...(syntax === 'jsx' || syntax === 'tsx' ? ['jsx' as const] : []),
    ],
  })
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
        scores.set(names.enter(functionLabel(node, ancestors.at(-1)?.node)), 1)
      shape.enter(node, names.current(), ancestors)
      if (
        decisions.has(node.type) ||
        (ast.isSwitchCase(node) && node.test !== null) ||
        (ast.isAssignmentExpression(node) &&
          ['&&=', '||=', '??='].includes(node.operator)) ||
        ((ast.isOptionalMemberExpression(node) ||
          ast.isOptionalCallExpression(node)) &&
          node.optional)
      ) {
        const scope = names.current()
        scores.set(scope, (scores.get(scope) ?? 1) + 1)
      }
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
  /**
   * Sum the complexity contributions for one file revision.
   * @param values - Function scores for the revision.
   * @returns Total measured complexity.
   */
  const total = (values: ReadonlyMap<string, number>) =>
    [...values.values()].reduce((a, b) => a + b, 0)
  const before = total(left.scores)
  const after = total(right.scores)
  const functions: FunctionComplexity[] = []
  for (const name of new Set([...left.scores.keys(), ...right.scores.keys()])) {
    const from = left.scores.get(name) ?? 0
    const to = right.scores.get(name) ?? 0
    if (from !== to)
      functions.push({ name, before: from, after: to, delta: to - from })
  }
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
): ((pair: SourcePair) => Complexity) | undefined {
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
  const selected = new Map<string, (pair: SourcePair) => Complexity>()
  const globs = new Map(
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
  for (const file of files) {
    /**
     * Check the current file against a precompiled pattern.
     * @param glob - Configured path glob.
     * @returns Whether the glob matches this file.
     */
    const matches = (glob: string) => globs.get(glob)?.match(file.path)
    const language = policy.languages.find((rule) => matches(rule.match))
    const compare = language && comparerFor(language.syntax, policy, grammars)
    if (
      file.binary ||
      file.path.includes('\n') ||
      policy.exclude.some(matches) ||
      !compare
    )
      file.unmeasured = 'Excluded, binary or unsupported'
    else selected.set(file.path, compare)
  }
  return selected
}

// Never treat a skipped or unparsable side as an empty file.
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
  const files = input.files.map((original) => {
    const file = { ...original }
    delete file.complexity
    delete file.unmeasured
    return file
  })
  const findings = input.findings.filter((f) => !measurementRules.has(f.rule))
  const commit: Commit = { ...input, files, findings }
  delete commit.complexity
  if (!policy.enabled) return commit
  if (!Number.isSafeInteger(policy.batchFiles) || policy.batchFiles < 1)
    throw new RangeError('Expected a positive complexity batch size')
  const selected = selectFiles(commit.files, policy, grammars)
  if (!selected.size) return commit
  const paths = [...selected.keys()]
  let offset = 0
  let sources = new Map<string, SourcePair>()
  let before = 0,
    after = 0,
    measured = 0
  for (const file of commit.files) {
    const compare = selected.get(file.path)
    if (!compare) continue
    if (offset % policy.batchFiles === 0)
      sources = load(paths.slice(offset, offset + policy.batchFiles))
    offset++
    const pair = sources.get(file.path)
    if (
      !pair ||
      Buffer.byteLength(pair.before) > policy.maxBytes ||
      Buffer.byteLength(pair.after) > policy.maxBytes
    ) {
      file.unmeasured = 'Source missing or too large'
      continue
    }
    try {
      file.complexity = compare(pair)
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof RangeError))
        throw error
      file.unmeasured = 'Unable to parse source'
      continue
    }
    if (commit.parents.length < 2)
      for (const o of file.complexity.observations ?? [])
        commit.findings.push({
          rule: o.kind,
          location: {
            path: file.path,
            line: o.line,
            symbol: o.name,
            basis: 'measurement',
            before: o.before,
            after: o.after,
            test: file.area === 'Tests',
          },
          severity: 'medium',
          detail:
            file.path +
            ' L' +
            String(o.line) +
            ' · ' +
            o.name +
            ' · ' +
            String(o.before) +
            ' → ' +
            String(o.after) +
            ' · ' +
            o.advice,
        })
    measured++
    before += file.complexity.before
    after += file.complexity.after
    for (const fn of file.complexity.functions)
      if (fn.delta >= policy.warnIncrease && commit.parents.length < 2) {
        commit.findings.push({
          rule: 'Complexity increase',
          location: {
            path: file.path,
            symbol: fn.name,
            basis: 'measurement',
            before: fn.before,
            after: fn.after,
            test: file.area === 'Tests',
          },
          severity: 'medium',
          detail:
            file.path +
            ' · ' +
            fn.name +
            ' grew from ' +
            String(fn.before) +
            ' to ' +
            String(fn.after) +
            '. Check branch coverage. Try Fowler’s Decompose Conditional to name the decision and separate its outcomes.',
        })
      }
  }
  return measured
    ? {
        ...commit,
        complexity: { before, after, delta: after - before, measured },
      }
    : commit
}
