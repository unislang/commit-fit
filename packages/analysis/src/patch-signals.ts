/** @file Verify candidate patch signals against added executable syntax before assigning severity. */

import { parse } from '@babel/parser'
import * as ast from '@babel/types'
import type { Commit, Settings, SourcePair } from '@commit-fit/domain'

type Policy = Settings['analysis']
type Syntax = Policy['complexity']['languages'][number]['syntax']
type File = Commit['files'][number]
type Evidence = { call?: number; html?: number; skip?: number }
export type Candidates = Map<string, Evidence>
export type ReadSources = (paths: string[]) => Map<string, SourcePair>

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
  const call = /\b(?:eval|execSync)\s*(?:\?\.)?\s*\(/.test(row)
  const html = /\.innerHTML\s*=(?!=)/.test(row)
  const skip = /\.skip\s*\(|@Disabled|@pytest\.mark\.skip/.test(row)
  if (!call && !html && !skip) return
  const target = targets.get(path) ?? {}
  if (call) target.call ??= line
  if (html) target.html ??= line
  if (skip) target.skip ??= line
  targets.set(path, target)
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
  const callee = node.callee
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
  matches: (path: string, patterns: string[]) => boolean,
  load?: ReadSources,
) {
  const results: Commit['findings'] = []
  const selected = files.filter((f) => candidates.has(f.path))
  const { batchFiles, languages } = policy.complexity
  if (!Number.isSafeInteger(batchFiles) || batchFiles < 1)
    throw new RangeError('Expected a positive syntax batch size')
  for (let i = 0; i < selected.length; i += batchFiles) {
    const batch = selected.slice(i, i + batchFiles)
    const entries = batch.map((file) => ({
      file,
      syntax: languages.find((l) => matches(file.path, [l.match]))?.syntax,
    }))
    const paths = entries
      .filter(({ file, syntax }) => syntax && !file.path.includes('\n'))
      .map(({ file }) => file.path)
    const sources = paths.length ? load?.(paths) : undefined
    for (const { file, syntax } of entries) {
      const path = file.path
      const source = sources?.get(path)?.after
      const checked =
        syntax && source !== undefined
          ? executable(source, syntax, file)
          : undefined
      const candidate = candidates.get(path)
      if (!candidate) continue
      const evidence = checked ?? candidate
      const test = matches(path, policy.tests)
      if (!syntax && !matches(path, policy.code) && load && !test) continue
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
        const basis = checked ? 'syntax' : 'pattern'
        results.push({
          rule,
          location: { path, line, basis, test },
          severity,
          detail:
            path +
            ':' +
            String(line) +
            ' · ' +
            (checked ? 'Executable syntax' : 'Unverified pattern') +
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
    }
  }
  return results
}
