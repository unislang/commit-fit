/** @file Verify candidate patch signals against added executable syntax before assigning severity. */

import { parse } from '@babel/parser'
import * as ast from '@babel/types'
import {
  isScriptSyntax,
  type Commit,
  type ScriptSyntax,
  type Settings,
  type SourcePair,
} from '@commit-fit/domain'

type Policy = Settings['analysis']
type Syntax = ScriptSyntax
type File = Commit['files'][number]
type Evidence = { call?: number; html?: number; skip?: number }
export type Candidates = Map<string, Evidence>
export type ReadSources = (paths: string[]) => Map<string, SourcePair>

const patterns: readonly [keyof Evidence, RegExp][] = [
  ['call', /\b(?:eval|execSync)\s*(?:\?\.)?\s*\(/],
  ['html', /\.innerHTML\s*=(?!=)/],
  ['skip', /\.skip\s*\(|@Disabled|@pytest\.mark\.skip/],
]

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
  for (const [kind, pattern] of patterns) {
    if (!pattern.test(row)) continue
    const target = targets.get(path) ?? {}
    target[kind] ??= line
    targets.set(path, target)
  }
}

/**
 * Identify the executable token and the exact source line for a supported operation.
 * @param node - Syntax node in the new revision.
 * @returns Matched evidence kind and one-based source location if recognized.
 */
function operation(node: ast.Node): [keyof Evidence, number] | undefined {
  if (
    ast.isAssignmentExpression(node, { operator: '=' }) &&
    ast.isMemberExpression(node.left) &&
    ast.isIdentifier(node.left.property, { name: 'innerHTML' })
  )
    return ['html', Number(node.left.property.loc?.start.line)]
  if (!ast.isCallExpression(node) && !ast.isOptionalCallExpression(node)) return
  return callEvidence(node.callee)
}

/**
 * Locate a direct or member call for execution and skipped-test checks.
 * @param callee - Called syntax, including optional chains.
 * @returns Matched operation and the line containing its identifier, if recognized.
 */
function callEvidence(
  callee: ast.CallExpression['callee'] | ast.OptionalCallExpression['callee'],
): [keyof Evidence, number] | undefined {
  const member =
    ast.isMemberExpression(callee) || ast.isOptionalMemberExpression(callee)
  const name = member ? callee.property : callee
  if (!ast.isIdentifier(name)) return
  const line = Number(name.loc?.start.line)
  if (member && name.name === 'skip') return ['skip', line]
  if (name.name === 'eval' || name.name === 'execSync') return ['call', line]
  return undefined
}

/**
 * Check the post-image so comments, strings and unchanged context cannot supply a match.
 * @param source - Complete new file contents from Git.
 * @param syntax - Configured parser dialect.
 * @param file - Path and ordered changed ranges.
 * @returns Confirmed observations or undefined when parsing is unavailable.
 * @throws For unexpected parser errors.
 */
function executable(source: string, syntax: Syntax, file: File) {
  try {
    const tree = parse(source, {
      sourceType: 'unambiguous',
      allowReturnOutsideFunction: true,
      plugins: [
        ...(syntax === 'ts' || syntax === 'tsx' ? ['typescript' as const] : []),
        ...(syntax === 'jsx' || syntax === 'tsx' ? ['jsx' as const] : []),
      ],
    })
    const result: Evidence = {}
    ast.traverseFast(tree, (node) => {
      const hit = operation(node)
      if (!hit) return
      const [kind, line] = hit
      if (
        file.ranges.some(
          (r) => line >= r.newStart && line < r.newStart + r.added,
        )
      )
        result[kind] ??= line
    })
    return result
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) return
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
function dialectOf(
  path: string,
  languages: Policy['complexity']['languages'],
  matches: Matcher,
) {
  const rule = languages.find((l) => matches(path, [l.match]))
  return rule && isScriptSyntax(rule.syntax) ? rule.syntax : undefined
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
  file: File,
  candidate: Evidence,
  syntax: Syntax | undefined,
  source: string | undefined,
) {
  const checked =
    syntax && source !== undefined
      ? executable(source, syntax, file)
      : undefined
  return { evidence: checked ?? candidate, verified: checked !== undefined }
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
  policy: Policy,
  result: ReturnType<typeof verify>,
) {
  const { evidence, verified } = result
  const results: Commit['findings'] = []
  /**
   * Preserve the matched location and the method used to verify it.
   * @param rule - Human-readable review rule.
   * @param line - One-based new-side line number.
   * @param severity - Priority for CLI and health checks.
   * @param advice - Suggested review action.
   */
  function record(
    rule: string,
    line: number,
    severity: 'medium' | 'high',
    advice: string,
  ) {
    const basis = verified ? 'syntax' : 'pattern'
    results.push({
      rule,
      location: { path, line, basis, test },
      severity,
      detail:
        path +
        ':' +
        String(line) +
        ' · ' +
        (verified ? 'Executable syntax' : 'Unverified pattern') +
        (test ? ' in test code' : '') +
        ' · ' +
        advice,
    })
  }
  if (policy.dynamicExecution && evidence.call)
    record(
      'Dynamic execution',
      evidence.call,
      'high',
      'Trace input trust before executing code or shell commands.',
    )
  if (policy.dynamicExecution && evidence.html)
    record(
      'Dynamic execution',
      evidence.html,
      test ? 'medium' : 'high',
      'Check whether untrusted values can reach this HTML assignment.',
    )
  if (policy.disabledChecks && evidence.skip)
    record(
      'Disabled checks',
      evidence.skip,
      'medium',
      'Verify the skip condition and when this check should run.',
    )
  return results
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
  files: File[],
  candidates: Candidates,
  policy: Policy,
  matches: Matcher,
  load?: ReadSources,
) {
  const results: Commit['findings'] = []
  const { batchFiles, languages } = policy.complexity
  const selected = files.flatMap((file) => {
    const candidate = candidates.get(file.path)
    if (!candidate) return []
    const syntax = dialectOf(file.path, languages, matches)
    const test = matches(file.path, policy.tests)
    if (load && !syntax && !test && !matches(file.path, policy.code)) return []
    return [{ file, candidate, syntax, test }]
  })
  if (!Number.isSafeInteger(batchFiles) || batchFiles < 1)
    throw new RangeError('Expected a positive syntax batch size')
  for (let i = 0; i < selected.length; i += batchFiles) {
    const batch = selected.slice(i, i + batchFiles)
    const paths = batch
      .filter(({ file, syntax }) => syntax && !file.path.includes('\n'))
      .map(({ file }) => file.path)
    const sources = paths.length ? load?.(paths) : undefined
    for (const { file, candidate, syntax, test } of batch) {
      const result = verify(
        file,
        candidate,
        syntax,
        sources?.get(file.path)?.after,
      )
      results.push(...findingsFor(file.path, test, policy, result))
    }
  }
  return results
}
