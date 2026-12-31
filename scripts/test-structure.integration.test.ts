/** @file Check the structure of unit, integration and end-to-end suites without importing them. */

import { globSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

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
      branchKinds.has(node.kind) || Boolean(ts.forEachChild(node, branches))
    )
  }

  const branchKinds: ReadonlySet<ts.SyntaxKind> = new Set([
    ts.SyntaxKind.IfStatement,
    ts.SyntaxKind.ConditionalExpression,
    ts.SyntaxKind.SwitchStatement,
  ])

  /**
   * Recognize documentation syntax, which carries no executable code.
   * @param node - Syntax node beneath a helper.
   * @returns Whether the node belongs to a JSDoc block.
   */
  function isDocNode(node: ts.Node) {
    return (
      node.kind >= ts.SyntaxKind.FirstJSDocNode &&
      node.kind <= ts.SyntaxKind.LastJSDocNode
    )
  }

  /**
   * List the lines a token occupies, including each line of a multiline string.
   * @param token - Leaf syntax node.
   * @param source - Module that contains the token.
   * @returns Zero-based line numbers from the token's start to its end.
   */
  function tokenLines(token: ts.Node, source: ts.SourceFile) {
    const start = source.getLineAndCharacterOfPosition(token.getStart()).line
    const end = source.getLineAndCharacterOfPosition(token.getEnd()).line
    return Array.from({ length: end - start + 1 }, (_, i) => start + i)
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
      if (isDocNode(current)) return
      if (current.getChildCount()) {
        current.getChildren().forEach(collect)
        return
      }
      tokenLines(current, source).forEach((line) => lines.add(line))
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
    if (!implemented(node) || registered(node)) return false
    return codeLines(node) > 35
  }

  /**
   * Recognize a function that has an implementation.
   * @param node - Candidate function or declaration.
   * @returns Whether the node is function-like and carries a body.
   */
  function implemented(node: ts.Node) {
    return ts.isFunctionLike(node) && 'body' in node && Boolean(node.body)
  }

  /**
   * Recognize the name of a suite or case registration.
   * @param name - Callee text.
   * @returns Whether the call registers a describe block or a test case.
   */
  function registers(name: string) {
    return group.test(name) || testCase.test(name)
  }

  /**
   * Recognize the callback of a suite or a case, which is not a helper.
   * @param node - Function with an implementation.
   * @returns Whether the function is the body of a describe block or a test case.
   */
  function registered(node: ts.Node) {
    const call = node.parent
    if (!ts.isCallExpression(call)) return false
    return registers(call.expression.getText()) && callback(call) === node
  }

  /**
   * Turn a failed convention into a reportable label.
   * @param failed - Whether the convention is broken.
   * @param label - Description of the broken convention.
   * @returns The label, or nothing when the convention holds.
   */
  function when(failed: boolean, label: string) {
    return failed ? [label] : []
  }

  /**
   * Read the callee text of a call.
   * @param node - Current syntax node.
   * @returns The callee as written, or an empty string for other syntax.
   */
  function callName(node: ts.Node) {
    return ts.isCallExpression(node) ? node.expression.getText() : ''
  }

  /**
   * Recognize a test case registration, including parameterized cases.
   * @param node - Current syntax node.
   * @param name - Callee text of the node.
   * @returns Whether the node registers a case.
   */
  function isCase(node: ts.Node, name: string): node is ts.CallExpression {
    return ts.isCallExpression(node) && testCase.test(name)
  }

  /**
   * Read the body of the function supplied to a registration.
   * @param call - Suite or test registration.
   * @returns The callback body, or undefined without an inline function.
   */
  function callbackBody(call: ts.CallExpression) {
    return callback(call)?.body
  }

  /**
   * Check that a case title states an expected behavior.
   * @param call - Test registration.
   * @returns Whether the first argument is a string beginning with "should".
   */
  function titled(call: ts.CallExpression) {
    return /^[\x27"\x60]should /.test(call.arguments[0]?.getText() ?? '')
  }

  /**
   * Check a case for a missing body or a runtime branch.
   * @param call - Test registration.
   * @returns Whether the case could select a different assertion at runtime.
   */
  function conditional(call: ts.CallExpression) {
    const body = callbackBody(call)
    return !body || branches(body)
  }

  /**
   * List the conventions that one test case breaks, in reporting order.
   * @param node - Current syntax node.
   * @param name - Callee text of the node.
   * @param depth - Number of enclosing describe blocks.
   * @returns Labels without line numbers, or nothing for other syntax.
   */
  function caseGaps(node: ts.Node, name: string, depth: number) {
    if (!isCase(node, name)) return []
    return [
      ...when(depth < 2, 'missing function group'),
      ...when(!titled(node), 'missing should'),
      ...when(conditional(node), 'expected an unconditional case'),
    ]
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
      const name = callName(node)
      const line =
        node.getSourceFile().getLineAndCharacterOfPosition(node.getStart())
          .line + 1
      const labels = [
        ...when(oversized(node), 'helper exceeds 35 lines'),
        ...caseGaps(node, name, depth),
        ...when(
          /\.(?:toHaveBeenCalled|toBeCalled)$/.test(name),
          'check count and arguments',
        ),
      ]
      cases += Number(isCase(node, name))
      issues.push(...labels.map((label) => `${line.toString()} ${label}`))
      const inner = depth + Number(group.test(name))
      ts.forEachChild(node, (child) => {
        visit(child, inner)
      })
    }
    visit(root, 0)
    if (!cases) issues.push('missing test cases')
    return issues
  }

  const restoreOnly =
    /^(?:before|after)(?:Each|All)\((?:vi\.restoreAllMocks|\(\)=>\{?vi\.restoreAllMocks\(\)\}?)\)$/

  /**
   * Recognize any use of mock clearing, which the configuration runs before every test.
   * @param node - Syntax node inside a suite.
   * @returns Whether the node names `vi.clearAllMocks`.
   */
  function clears(node: ts.Node) {
    return (
      ts.isPropertyAccessExpression(node) &&
      node.getText() === 'vi.clearAllMocks'
    )
  }

  /**
   * Recognize a hook that does nothing but restore mocks. A restore inside a
   * longer hook stays allowed, because later teardown may need real behaviour.
   * @param node - Syntax node inside a suite.
   * @returns Whether the node is such a hook, however it is spelled.
   */
  function restoresOnly(node: ts.Node) {
    return (
      ts.isCallExpression(node) &&
      restoreOnly.test(node.getText().replace(/[\s;]/g, ''))
    )
  }

  /**
   * Search a node and everything nested in it.
   * @param node - Syntax node to start from.
   * @param matches - Predicate applied to each node.
   * @returns Whether any node satisfies the predicate.
   */
  function anyNode(
    node: ts.Node,
    matches: (node: ts.Node) => boolean,
  ): boolean {
    return matches(node) || node.getChildren().some((n) => anyNode(n, matches))
  }

  /**
   * Look for mock handling that only repeats the configuration, at any depth.
   * @param suite - Root callback body.
   * @returns Whether the suite clears mocks or registers a restore-only hook.
   */
  function repeatsConfig(suite: ts.Block) {
    return anyNode(suite, (node) => clears(node) || restoresOnly(node))
  }

  /**
   * Require one filename suite without hooks the configuration already provides.
   * @param path - Test module name.
   * @param source - Contents to parse without executing the suite.
   * @returns Violations for this file.
   */
  function problems(path: string, source: string) {
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)
    const statements = file.statements.filter(
      (s) => !ts.isImportDeclaration(s) && !ts.isModuleDeclaration(s),
    )
    const root = rootExpression(statements)
    if (!root) return ['expected one root suite']
    if (!isSuite(root)) return ['expected describe']
    return suiteProblems(path, root)
  }

  /**
   * Take the statement of a module that has exactly one besides its imports.
   * @param statements - Top-level statements other than imports and module declarations.
   * @returns The only statement, or undefined for none or several.
   */
  function sole(statements: readonly ts.Statement[]) {
    return statements.length === 1 ? statements[0] : undefined
  }

  /**
   * Find the expression that should register the file's root suite.
   * @param statements - Top-level statements other than imports and module declarations.
   * @returns The only top-level expression, or undefined when the file has another shape.
   */
  function rootExpression(statements: readonly ts.Statement[]) {
    const first = sole(statements)
    return first && ts.isExpressionStatement(first)
      ? first.expression
      : undefined
  }

  /**
   * Recognize a describe registration.
   * @param root - Only top-level expression of the file.
   * @returns Whether the expression registers a suite.
   */
  function isSuite(root: ts.Expression): root is ts.CallExpression {
    return ts.isCallExpression(root) && group.test(root.expression.getText())
  }

  /**
   * Compare the suite title with the module under test, except in end-to-end suites.
   * @param path - Test module name.
   * @param title - Literal title of the root suite.
   * @returns The expected title when it differs, or undefined.
   */
  function nameIssue(path: string, title: string) {
    const expected = basename(path).replace(
      /\.(?:integration\.)?test\.ts$/,
      '.ts',
    )
    return !path.endsWith('.e2e.test.ts') && title !== expected
      ? `expected ${expected}`
      : undefined
  }

  /**
   * Require a literal suite title that names the module under test.
   * @param path - Test module name.
   * @param root - File's root suite.
   * @returns The broken convention, or undefined for a matching title.
   */
  function titleIssue(path: string, root: ts.CallExpression) {
    const title = root.arguments[0]
    if (!title || !ts.isStringLiteral(title)) return 'expected filename'
    return nameIssue(path, title.text)
  }

  /**
   * Read the block of the root suite callback.
   * @param root - File's root suite.
   * @returns The block, or undefined for a missing or expression-bodied callback.
   */
  function suiteBody(root: ts.CallExpression) {
    const body = callbackBody(root)
    return body && ts.isBlock(body) ? body : undefined
  }

  /**
   * Reject mock hooks that Vitest already runs before every test.
   * @param suite - Root callback body.
   * @returns The broken convention, or undefined when no such hook is registered.
   */
  function hookIssue(suite: ts.Block) {
    return repeatsConfig(suite) ? 'redundant mock hook' : undefined
  }

  /**
   * Require a suite block free of redundant mock hooks.
   * @param root - File's root suite.
   * @returns The broken convention, or undefined for a complete suite.
   */
  function bodyIssue(root: ts.CallExpression) {
    const suite = suiteBody(root)
    return suite ? hookIssue(suite) : 'missing suite body'
  }

  /**
   * Check the title, body and cases of the root suite in that order.
   * @param path - Test module name.
   * @param root - File's root suite.
   * @returns The first structural violation, or every case violation.
   */
  function suiteProblems(path: string, root: ts.CallExpression) {
    const issue = titleIssue(path, root) ?? bodyIssue(root)
    return issue ? [issue] : caseIssues(root)
  }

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
  describe('repeatsConfig', () => {
    it('should allow a restore that precedes other teardown', () => {
      expect(
        problems(
          'a.test.ts',
          "describe('a.ts',()=>{afterEach(()=>{vi.restoreAllMocks();db.close()});describe('run',()=>{it('should pass',()=>{expect(1).toBe(1)})})})",
        ),
      ).toEqual([])
    })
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
      [
        "describe('a.ts',()=>{beforeEach(vi.clearAllMocks)})",
        'redundant mock hook',
      ],
      [
        "describe('a.ts',()=>{afterEach(vi.restoreAllMocks)})",
        'redundant mock hook',
      ],
      [
        "describe('a.ts',()=>{describe('run',()=>{beforeEach(()=>{vi.clearAllMocks();reset()})})})",
        'redundant mock hook',
      ],
      [
        "describe('a.ts',()=>{describe('run',()=>{afterEach(() => { vi.restoreAllMocks(); })})})",
        'redundant mock hook',
      ],
      [
        "describe('a.ts',()=>{afterAll(() => vi.restoreAllMocks())})",
        'redundant mock hook',
      ],
      ["describe('a.ts',()=>{it('should pass',()=>{})})", 'function group'],
      [
        "describe('a.ts',()=>{describe('run',()=>it('should pass',()=>{if(ok)expect(ok)}))})",
        'unconditional case',
      ],
    ])('should detect %s', (source, issue) => {
      expect(problems('a.test.ts', source)).toContainEqual(
        expect.stringContaining(issue),
      )
    })
  })
})
