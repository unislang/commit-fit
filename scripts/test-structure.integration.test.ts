/** @file Check the structure of unit, integration and end-to-end suites without importing them. */

import { globSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('test-structure.ts', () => {
  const paths = globSync(
    ['*.test.ts', '{apps,packages,scripts}/**/*.test.ts'],
    { exclude: ['**/node_modules/**', '**/dist/**'] },
  )
  const group = /^(?:test\.)?describe$/
  const testCase = /^(?:it|test)(?:\.each\(|$)/

  /**
   * Get the last function argument of a test, including parameterized cases.
   * @param call - Suite, test or hook registration.
   * @returns Inline function supplied to the registration.
   */
  function callback(call: ts.CallExpression) {
    return call.arguments.find(
      (node) => ts.isArrowFunction(node) || ts.isFunctionExpression(node),
    )
  }

  /**
   * Recognize a branch in a case body while leaving reusable fixture builders alone.
   * @param node - Statement or expression inside a case.
   * @returns True for branches that would select a different assertion at runtime.
   */
  function branches(node: ts.Node): boolean {
    if (ts.isFunctionLike(node)) return false
    return (
      ts.isIfStatement(node) ||
      ts.isConditionalExpression(node) ||
      ts.isSwitchStatement(node) ||
      (ts.forEachChild(node, branches) ?? false)
    )
  }

  /**
   * Count physical lines with syntax tokens, excluding comment-only and blank lines.
   * @param node - Helper, hook or fixture implementation.
   * @returns Number of lines occupied by code.
   */
  function codeLines(node: ts.Node) {
    const source = node.getSourceFile()
    const lines = new Set<number>()
    /**
     * Count all lines of a token once, including multiline string values.
     * @param current - Syntax node beneath the helper.
     */
    function collect(current: ts.Node) {
      if (
        current.kind >= ts.SyntaxKind.FirstJSDocNode &&
        current.kind <= ts.SyntaxKind.LastJSDocNode
      )
        return
      if (current.getChildCount()) {
        current.getChildren().forEach(collect)
        return
      }
      const start = source.getLineAndCharacterOfPosition(
        current.getStart(),
      ).line
      const end = source.getLineAndCharacterOfPosition(current.getEnd()).line
      for (let i = start; i <= end; i++) lines.add(i)
    }
    collect(node)
    return lines.size
  }

  /**
   * Identify test helpers without exempting arbitrary callbacks or lifecycle hooks.
   * @param node - Candidate function or declaration.
   * @returns True for a helper above the source size limit.
   */
  function oversized(node: ts.Node) {
    if (!ts.isFunctionLike(node) || !('body' in node) || !node.body)
      return false
    const call = node.parent
    if (ts.isCallExpression(call)) {
      const name = call.expression.getText()
      if ((group.test(name) || testCase.test(name)) && callback(call) === node)
        return false
    }
    return codeLines(node) > 35
  }

  /**
   * Walk the suite and report cases without a function group or an unconditional behavior.
   * @param root - File's root suite.
   * @returns Failed conventions and their source line numbers.
   */
  function caseIssues(root: ts.CallExpression) {
    const issues: string[] = []
    let cases = 0
    /**
     * Inspect a call and pass the current describe depth to its children.
     * @param node - Current syntax node.
     * @param depth - Number of enclosing describe blocks.
     */
    function visit(node: ts.Node, depth: number) {
      const name = ts.isCallExpression(node) ? node.expression.getText() : ''
      const line =
        node.getSourceFile().getLineAndCharacterOfPosition(node.getStart())
          .line + 1
      if (oversized(node))
        issues.push(`${line.toString()} helper exceeds 35 lines`)
      if (ts.isCallExpression(node) && testCase.test(name)) {
        cases++
        const body = callback(node)?.body
        if (depth < 2) issues.push(`${line.toString()} missing function group`)
        if (!/^[\x27"\x60]should /.test(node.arguments[0]?.getText() ?? ''))
          issues.push(`${line.toString()} missing should`)
        if (!body || branches(body))
          issues.push(`${line.toString()} expected an unconditional case`)
      }
      if (/\.(?:toHaveBeenCalled|toBeCalled)$/.test(name))
        issues.push(`${line.toString()} check count and arguments`)
      ts.forEachChild(node, (child) => {
        visit(child, group.test(name) ? depth + 1 : depth)
      })
    }
    visit(root, 0)
    if (!cases) issues.push('missing test cases')
    return issues
  }

  /**
   * Look for both lifecycle hooks directly inside a Vitest file suite.
   * @param suite - Root callback body.
   * @returns Whether setup and cleanup are registered for every case.
   */
  function hasHooks(suite: ts.Block) {
    const hooks = suite.statements.flatMap((s) =>
      ts.isExpressionStatement(s) && ts.isCallExpression(s.expression)
        ? [s.expression.expression.getText()]
        : [],
    )

    return hooks.includes('beforeEach') && hooks.includes('afterEach')
  }

  /**
   * Require one filename suite with file-scoped setup and teardown.
   * @param path - Test module name.
   * @param source - Contents to parse without executing the suite.
   * @returns Violations for this file.
   */
  function problems(path: string, source: string) {
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)
    const statements = file.statements.filter(
      (s) => !ts.isImportDeclaration(s) && !ts.isModuleDeclaration(s),
    )
    const first = statements[0]
    if (statements.length !== 1 || !first || !ts.isExpressionStatement(first))
      return ['expected one root suite']
    const root = first.expression
    if (!ts.isCallExpression(root) || !group.test(root.expression.getText()))
      return ['expected describe']
    const title = root.arguments[0]
    const expected = basename(path).replace(
      /\.(?:integration\.)?test\.ts$/,
      '.ts',
    )
    const browser = root.expression.getText() === 'test.describe'
    if (!title || !ts.isStringLiteral(title)) return ['expected filename']
    if (!path.endsWith('.e2e.test.ts') && title.text !== expected)
      return [`expected ${expected}`]
    const suite = callback(root)?.body
    if (!suite || !ts.isBlock(suite)) return ['missing suite body']
    if (!browser && !hasHooks(suite)) return ['missing setup or teardown']
    return caseIssues(root)
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('oversized', () => {
    it.each([
      [33, false],
      [34, true],
    ] as const)(
      'should count %i statements and both braces while ignoring comments',
      (length, expected) => {
        const body = [
          '// header',
          ...Array.from({ length }, () => 'work()'),
        ].join('\n')
        const file = ts.createSourceFile(
          'case.ts',
          `function helper(){\n${body}\n}`,
          ts.ScriptTarget.Latest,
          true,
        )
        const fn = file.statements[0]
        expect(fn && oversized(fn)).toBe(expected)
      },
    )
  })
  describe('problems', () => {
    it('should keep workspace tests in one suite with unconditional grouped cases', () => {
      expect(paths.length).toBeGreaterThan(0)
      const issues = paths.flatMap((path) =>
        problems(path, readFileSync(path, 'utf8')).map(
          (issue) => `${path} · ${issue}`,
        ),
      )
      expect(issues).toEqual([])
    })
    it.each([
      ["describe('a.ts',()=>{});describe('b.ts',()=>{})", 'one root suite'],
      ["describe('b.ts',()=>{})", 'expected a.ts'],
      ["describe('a.ts',()=>{})", 'missing setup'],
      [
        "describe('a.ts',()=>{beforeEach(setup); afterEach(clean); it('should pass',()=>{})})",
        'function group',
      ],
      [
        "describe('a.ts',()=>{beforeEach(setup); afterEach(clean); describe('run',()=>it('should pass',()=>{if(ok)expect(ok)}))})",
        'unconditional case',
      ],
    ])('should detect %s', (source, issue) => {
      expect(problems('a.test.ts', source)).toContainEqual(
        expect.stringContaining(issue),
      )
    })
  })
})
