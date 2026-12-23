/** @file Compare cyclomatic complexity and structural observations across source revisions. */

import { structure, growth } from './structure.js'
import { parse } from '@babel/parser'
import * as ast from '@babel/types'
import { Minimatch } from 'minimatch'
import {
  defaults,
  type SourcePair,
  type Complexity,
  type Commit,
  type Settings,
} from '@commit-fit/domain'

type Policy = Settings['analysis']['complexity']
type Syntax = Policy['languages'][number]['syntax']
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
export function parseModule(source: string, syntax: Syntax) {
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
function snapshot(source: string, syntax: Syntax, policy: Policy) {
  const tree = parseModule(source, syntax)
  const shape = structure(policy.documentation)
  const scores = new Map<string, number>()
  const stack: string[] = []
  const occurrences = new Map<string, number>()
  ast.traverse(tree, {
    /**
     * Track function identity and decisions while entering the syntax tree.
     * @param node - Current syntax node.
     * @param ancestors - Enclosing nodes supplied by Babel.
     * @throws If structural analysis requires an unavailable location.
     */
    enter(node, ancestors) {
      if (ast.isFunction(node)) {
        const parent = ancestors.at(-1)?.node
        let label = '(anonymous)'
        if ('id' in node && node.id) label = node.id.name
        else if ('key' in node && ast.isIdentifier(node.key))
          label = node.key.name
        else if (
          ast.isVariableDeclarator(parent) &&
          ast.isIdentifier(parent.id)
        )
          label = parent.id.name
        const base = [...stack.slice(-1), label].join('.')
        const n = (occurrences.get(base) ?? 0) + 1
        occurrences.set(base, n)
        const key = n === 1 ? base : base + ' #' + String(n)
        stack.push(key)
        scores.set(key, 1)
      }
      shape.enter(node, stack.at(-1) ?? '(module)', ancestors)
      if (
        decisions.has(node.type) ||
        (ast.isSwitchCase(node) && node.test !== null) ||
        (ast.isAssignmentExpression(node) &&
          ['&&=', '||=', '??='].includes(node.operator)) ||
        ((ast.isOptionalMemberExpression(node) ||
          ast.isOptionalCallExpression(node)) &&
          node.optional)
      ) {
        const scope = stack.at(-1) ?? '(module)'
        scores.set(scope, (scores.get(scope) ?? 1) + 1)
      }
    },
    /**
     * Restore the enclosing scope after visiting a node.
     * @param node - Node whose children were visited.
     */
    exit(node) {
      shape.exit(node)
      if (ast.isFunction(node)) stack.pop()
    },
  })
  return { scores, shape }
}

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
  syntax: Syntax,
  policy: Policy = defaults.analysis.complexity,
): Complexity {
  const { scores: old, shape: left } = snapshot(pair.before, syntax, policy)
  const { scores: current, shape: right } = snapshot(pair.after, syntax, policy)
  /**
   * Sum the complexity contributions for one file revision.
   * @param values - Function scores for the revision.
   * @returns Total measured complexity.
   */
  const total = (values: Map<string, number>) =>
    [...values.values()].reduce((a, b) => a + b, 0)
  const before = total(old)
  const after = total(current)
  const functions: Complexity['functions'] = []
  for (const name of new Set([...old.keys(), ...current.keys()])) {
    const from = old.get(name) ?? 0
    const to = current.get(name) ?? 0
    if (from !== to)
      functions.push({ name, before: from, after: to, delta: to - from })
  }
  const observations = growth(left, right, policy)
  return {
    before,
    after,
    delta: after - before,
    functions,
    ...(observations.length ? { observations } : {}),
  }
}

const measurementRules = new Set([
  'Complexity increase',
  'Loop nesting',
  'Long Method',
  'Long Parameter List',
  'Missing function documentation',
  'Nested conditionals',
  'Switch Statements',
])

// Never treat a skipped or unparsable side as an empty file.
/**
 * Replace prior measurements and generated findings without mutating the supplied commit.
 * @param input - Commit to evaluate.
 * @param load - Batch reader for before and after sources.
 * @param policy - Language, size, batching and review policy.
 * @returns A new commit recording scores and reasons for gaps.
 * @throws For invalid batch sizes, source reader failures or unexpected parser errors.
 */
export function measureComplexity(
  input: Readonly<Commit>,
  load: (paths: string[]) => Map<string, SourcePair>,
  policy: Policy = defaults.analysis.complexity,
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
  const selected = new Map<string, Syntax>()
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
  for (const file of commit.files) {
    /**
     * Check the current file against a precompiled pattern.
     * @param glob - Configured path glob.
     * @returns Whether the glob matches this file.
     */
    const matches = (glob: string) => globs.get(glob)?.match(file.path)
    const language = policy.languages.find((rule) => matches(rule.match))
    if (
      file.binary ||
      file.path.includes('\n') ||
      policy.exclude.some(matches) ||
      !language
    )
      file.unmeasured = 'Excluded, binary or unsupported'
    else selected.set(file.path, language.syntax)
  }
  if (!selected.size) return commit
  const paths = [...selected.keys()]
  let offset = 0
  let sources = new Map<string, SourcePair>()
  let before = 0,
    after = 0,
    measured = 0
  for (const file of commit.files) {
    const syntax = selected.get(file.path)
    if (!syntax) continue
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
      file.complexity = compareComplexity(pair, syntax, policy)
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
