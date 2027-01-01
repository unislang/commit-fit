/** @file Verify candidate patch signals against added executable syntax before assigning severity. */

import { parse } from '@babel/parser'
import * as ast from '@babel/types'
import {
  isScriptSyntax,
  type AnalysisSettings,
  type LanguageRule,
  type ScriptSyntax,
  type SourcePair,
  type ChangedFile,
  type Finding,
} from '@commit-fit/domain'

type Evidence = { call?: number; html?: number; skip?: number }
type Kind = keyof Evidence
type Hit = [Kind, number]
export type Candidates = Map<string, Evidence>
export type ReadSources = (paths: string[]) => Map<string, SourcePair>

const patterns: readonly [Kind, RegExp][] = [
  ['call', /\b(?:eval|execSync)\s*(?:\?\.)?\s*\(/],
  ['html', /\.innerHTML\s*=(?!=)/],
  ['skip', /\.skip\s*\(|@Disabled|@pytest\.mark\.skip/],
]

const directCalls = new Map<string, Kind>([
  ['eval', 'call'],
  ['execSync', 'call'],
])
const memberCalls = new Map<string, Kind>([...directCalls, ['skip', 'skip']])

/** Babel parser plugins that each script dialect needs. */
const dialectPlugins: Record<ScriptSyntax, readonly ('typescript' | 'jsx')[]> =
  {
    js: [],
    jsx: ['jsx'],
    ts: ['typescript'],
    tsx: ['typescript', 'jsx'],
  }

/**
 * Parse one module using the repository's configured dialect.
 * @param source - Committed source text.
 * @param syntax - JS or TS dialect with optional JSX support.
 * @returns Babel syntax tree for structural, import and patch analysis.
 * @throws If the source is invalid for this dialect.
 */
export function parseModule(source: string, syntax: ScriptSyntax) {
  return parse(source, {
    sourceType: 'unambiguous',
    allowReturnOutsideFunction: true,
    plugins: [...dialectPlugins[syntax]],
  })
}

/**
 * Keep the first location recorded for a check.
 * @param evidence - Locations per check, updated in place.
 * @param kind - Matched check.
 * @param line - One-based location on the new side.
 */
function mark(evidence: Evidence, kind: Kind, line: number) {
  evidence[kind] ??= line
}

/**
 * Read the candidate evidence of a path, creating it on first use.
 * @param targets - Candidate index for the current revision.
 * @param path - Repository-relative file path.
 * @returns The indexed evidence of the path.
 */
function evidenceFor(targets: Candidates, path: string) {
  const target = targets.get(path) ?? {}
  targets.set(path, target)
  return target
}

/**
 * Retain the first matching position per check and path without retaining the patch.
 * @param targets - Candidate index for the current revision.
 * @param path - Repository-relative file path.
 * @param line - One-based location on the new side.
 * @param row - Added line including its patch marker.
 */
export function collectSignal(
  targets: Candidates,
  path: string,
  line: number,
  row: string,
) {
  for (const [kind, pattern] of patterns)
    if (pattern.test(row)) mark(evidenceFor(targets, path), kind, line)
}

/**
 * Read the first source line of a syntax node.
 * @param node - Syntax node in the new revision.
 * @returns The one-based line, or NaN for a node without a location.
 */
function lineOf(node: ast.Node) {
  return Number(node.loc?.start.line)
}

/**
 * Read the member property that a plain assignment writes.
 * @param node - Syntax node in the new revision.
 * @returns The assigned property, if the node assigns to a member.
 */
function assignedProperty(node: ast.Node) {
  return ast.isAssignmentExpression(node, { operator: '=' }) &&
    ast.isMemberExpression(node.left)
    ? node.left.property
    : undefined
}

/**
 * Locate an assignment to an `innerHTML` property.
 * @param node - Syntax node in the new revision.
 * @returns HTML evidence at the property, if the node is such an assignment.
 */
function htmlEvidence(node: ast.Node): Hit | undefined {
  const property = assignedProperty(node)
  return ast.isIdentifier(property, { name: 'innerHTML' })
    ? ['html', lineOf(property)]
    : undefined
}

/**
 * Match an identifier against the calls of one check table.
 * @param name - Called identifier or member property, if any.
 * @param calls - Checks by called name.
 * @returns Matched operation and the line containing its identifier, if recognized.
 */
function namedCall(
  name: ast.Node | undefined,
  calls: Map<string, Kind>,
): Hit | undefined {
  if (!ast.isIdentifier(name)) return undefined
  const kind = calls.get(name.name)
  return kind && [kind, lineOf(name)]
}

/**
 * Read what a plain or optional call invokes.
 * @param node - Syntax node in the new revision.
 * @returns The called syntax, if the node is a call.
 */
function calleeOf(node: ast.Node) {
  return ast.isCallExpression(node) || ast.isOptionalCallExpression(node)
    ? node.callee
    : undefined
}

/**
 * Locate a direct or member call for execution and skipped-test checks.
 * @param node - Syntax node in the new revision.
 * @returns Matched operation and the line containing its identifier, if recognized.
 */
function callEvidence(node: ast.Node) {
  const callee = calleeOf(node)
  return ast.isMemberExpression(callee) ||
    ast.isOptionalMemberExpression(callee)
    ? namedCall(callee.property, memberCalls)
    : namedCall(callee, directCalls)
}

/**
 * Identify the executable token and the exact source line for a supported operation.
 * @param node - Syntax node in the new revision.
 * @returns Matched evidence kind and one-based source location if recognized.
 */
function operation(node: ast.Node) {
  return htmlEvidence(node) ?? callEvidence(node)
}

/**
 * Keep the first operation of each kind on an added line.
 * @param tree - Parsed post-image.
 * @param file - Path and ordered changed ranges.
 * @returns Confirmed observations.
 */
function confirmed(tree: ast.Node, file: ChangedFile) {
  const result: Evidence = {}
  /**
   * Test whether a line was added by the patch.
   * @param line - One-based location on the new side.
   * @returns Whether a changed range contains the line.
   */
  const added = (line: number) =>
    file.ranges.some((r) => line >= r.newStart && line < r.newStart + r.added)
  ast.traverseFast(tree, (node) => {
    const hit = operation(node)
    if (hit && added(hit[1])) mark(result, ...hit)
  })
  return result
}

/**
 * Recognize the failures of invalid or excessively nested source.
 * @param error - Value thrown while parsing or traversing.
 * @returns Whether the source should fall back to text evidence.
 */
function unparsable(error: unknown) {
  return error instanceof SyntaxError || error instanceof RangeError
}

/**
 * Check the post-image so comments, strings and unchanged context cannot supply a match.
 * @param source - Complete new file contents from Git.
 * @param syntax - Configured parser dialect.
 * @param file - Path and ordered changed ranges.
 * @returns Confirmed observations or undefined when parsing is unavailable.
 * @throws For unexpected parser errors.
 */
function executable(source: string, syntax: ScriptSyntax, file: ChangedFile) {
  try {
    return confirmed(parseModule(source, syntax), file)
  } catch (error) {
    if (unparsable(error)) return undefined
    throw error
  }
}

type Matcher = (path: string, patterns: string[]) => boolean

/**
 * Find the Babel dialect that verifies a path. Execution signals are
 * JavaScript calls, so other languages fall back to text evidence.
 * @param path - Changed file path.
 * @param languages - Ordered complexity language rules.
 * @param matches - Shared path glob matcher.
 * @returns The dialect of the first matching rule, if Babel parses it.
 */
export function dialectOf(
  path: string,
  languages: readonly LanguageRule[],
  matches: Matcher,
) {
  const rule = languages.find((l) => matches(path, [l.match]))
  return rule && isScriptSyntax(rule.syntax) ? rule.syntax : undefined
}

/**
 * Check a file against its post-image when both a dialect and a source exist.
 * @param file - File and changed ranges.
 * @param syntax - Configured syntax, if supported.
 * @param source - Bounded post-image when available.
 * @returns Confirmed observations, or undefined when the file cannot be parsed.
 * @throws If an unexpected parser error occurs.
 */
function checkedEvidence(
  file: ChangedFile,
  syntax: ScriptSyntax | undefined,
  source: string | undefined,
) {
  if (!syntax || source === undefined) return undefined
  return executable(source, syntax, file)
}

/**
 * Resolve candidates to parser-verified locations or a clearly labeled text fallback.
 * @param file - File and changed ranges.
 * @param candidate - Original text matches.
 * @param syntax - Configured syntax, if supported.
 * @param source - Bounded post-image when available.
 * @returns Locations and whether they were verified.
 * @throws If an unexpected parser error occurs.
 */
function verify(
  file: ChangedFile,
  candidate: Evidence,
  syntax: ScriptSyntax | undefined,
  source: string | undefined,
) {
  const checked = checkedEvidence(file, syntax, source)
  return { evidence: checked ?? candidate, verified: checked !== undefined }
}

type Check = {
  readonly kind: Kind
  readonly rule: string
  readonly flag: 'dynamicExecution' | 'disabledChecks'
  readonly severity: 'medium' | 'high'
  readonly testSeverity: 'medium' | 'high'
  readonly advice: string
}

const checks: readonly Check[] = [
  {
    kind: 'call',
    rule: 'Dynamic execution',
    flag: 'dynamicExecution',
    severity: 'high',
    testSeverity: 'high',
    advice: 'Trace input trust before executing code or shell commands.',
  },
  {
    kind: 'html',
    rule: 'Dynamic execution',
    flag: 'dynamicExecution',
    severity: 'high',
    testSeverity: 'medium',
    advice: 'Check whether untrusted values can reach this HTML assignment.',
  },
  {
    kind: 'skip',
    rule: 'Disabled checks',
    flag: 'disabledChecks',
    severity: 'medium',
    testSeverity: 'medium',
    advice: 'Verify the skip condition and when this check should run.',
  },
]

const syntaxBasis = ['syntax', 'Executable syntax'] as const
const patternBasis = ['pattern', 'Unverified pattern'] as const

type Site = { path: string; line: number; test: boolean }

/**
 * Preserve the matched location and the method used to verify it.
 * @param check - Rule, severities and suggested review action.
 * @param site - File, one-based new-side line and whether it is test code.
 * @param verified - Whether the parser confirmed the location.
 * @returns One finding with its evidence and review action.
 */
function finding(check: Check, site: Site, verified: boolean): Finding {
  const { path, line, test } = site
  const [basis, label] = verified ? syntaxBasis : patternBasis
  const [severity, context] = test
    ? ([check.testSeverity, ' in test code'] as const)
    : ([check.severity, ''] as const)
  return {
    rule: check.rule,
    location: { path, line, basis, test },
    severity,
    detail: `${path}:${String(line)} · ${label}${context} · ${check.advice}`,
  }
}

/**
 * Format a verified file's enabled checks with evidence, severity and a review action.
 * @param path - Repository-relative file name.
 * @param test - Whether the path matches the configured tests.
 * @param policy - Enabled diagnostic checks.
 * @param result - Locations and source verification status.
 * @returns At most one finding per operation kind.
 */
function findingsFor(
  path: string,
  test: boolean,
  policy: AnalysisSettings,
  result: ReturnType<typeof verify>,
) {
  return checks.flatMap((check) => {
    const line = result.evidence[check.kind]
    return policy[check.flag] && line
      ? [finding(check, { path, line, test }, result.verified)]
      : []
  })
}

type Selected = {
  file: ChangedFile
  candidate: Evidence
  syntax: ScriptSyntax | undefined
  test: boolean
}

/**
 * Pair a changed file with its candidate matches, dialect and test context.
 * @param file - Changed file including added line ranges.
 * @param candidates - Per-file hints collected while streaming the diff.
 * @param policy - Language rules and test conventions.
 * @param matches - Shared path glob matcher.
 * @returns One selection, or nothing for a file without candidates.
 */
function candidateOf(
  file: ChangedFile,
  candidates: Candidates,
  policy: AnalysisSettings,
  matches: Matcher,
): Selected[] {
  const candidate = candidates.get(file.path)
  if (!candidate) return []
  const syntax = dialectOf(file.path, policy.complexity.languages, matches)
  return [{ file, candidate, syntax, test: matches(file.path, policy.tests) }]
}

/**
 * Tell whether a file is parsed, a test or configured code.
 * @param item - Selected file with its dialect and test context.
 * @param policy - Code conventions.
 * @param matches - Shared path glob matcher.
 * @returns Whether text evidence from the file is worth reporting.
 */
function relevant(item: Selected, policy: AnalysisSettings, matches: Matcher) {
  return (
    Boolean(item.syntax) || item.test || matches(item.file.path, policy.code)
  )
}

/**
 * Read the configured syntax batch size.
 * @param policy - Source limits.
 * @returns A positive number of files per source request.
 * @throws For a size that would not advance.
 */
function batchSize(policy: AnalysisSettings) {
  const { batchFiles } = policy.complexity
  if (!Number.isSafeInteger(batchFiles) || batchFiles < 1)
    throw new RangeError('Expected a positive syntax batch size')
  return batchFiles
}

/**
 * Load the post-images of the parsed files in one batch.
 * @param batch - Selected files.
 * @param load - Bounded source reader, when a complete post-image is available.
 * @returns Sources by path, empty without a reader or a parsed file.
 * @throws For unexpected source failures.
 */
function sourcesFor(batch: Selected[], load?: ReadSources) {
  const paths = batch
    .filter(({ file, syntax }) => syntax && !file.path.includes('\n'))
    .map(({ file }) => file.path)
  if (!load || !paths.length) return new Map<string, SourcePair>()
  return load(paths)
}

/**
 * Verify one batch of selected files and format their findings.
 * @param batch - Selected files.
 * @param policy - Enabled diagnostic checks.
 * @param load - Bounded source reader, when a complete post-image is available.
 * @returns Findings in file order.
 * @throws For unexpected source or parser failures.
 */
function batchFindings(
  batch: Selected[],
  policy: AnalysisSettings,
  load?: ReadSources,
) {
  const sources = sourcesFor(batch, load)
  return batch.flatMap(({ file, candidate, syntax, test }) => {
    const source = sources.get(file.path)?.after
    const result = verify(file, candidate, syntax, source)
    return findingsFor(file.path, test, policy, result)
  })
}

/**
 * Turn candidate matches into reviewable findings with confidence and test context.
 * @param files - Changed files including added line ranges.
 * @param candidates - Per-file hints collected while streaming the diff.
 * @param policy - Review flags, language and source limits.
 * @param matches - Shared path glob matcher.
 * @param load - Bounded source reader, when a complete post-image is available.
 * @returns At most one execution, HTML and skip signal per file.
 * @throws For an invalid batch size or unexpected source or parser failures.
 */
export function patchSignals(
  files: ChangedFile[],
  candidates: Candidates,
  policy: AnalysisSettings,
  matches: Matcher,
  load?: ReadSources,
) {
  const results: Finding[] = []
  const selected = files
    .flatMap((file) => candidateOf(file, candidates, policy, matches))
    .filter((item) => !load || relevant(item, policy, matches))
  const size = batchSize(policy)
  for (let i = 0; i < selected.length; i += size)
    results.push(...batchFindings(selected.slice(i, i + size), policy, load))
  return results
}
