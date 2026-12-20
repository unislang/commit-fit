/** @file Enforce documentation coverage across authored TypeScript and its domain folders. */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, extname } from 'node:path'
import ts from 'typescript'
import { expect, test } from 'vitest'

const domains = new Set<string>()
/**
 * Collect maintained TypeScript files and the domain directories that own them.
 * @param root - Workspace subtree to inventory.
 * @returns Paths of implementation, tool and test modules.
 * @throws If a source directory cannot be read.
 */
function collect(root: string): string[] {
  domains.add(root)
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name)
    if (entry.isDirectory())
      return ['dist', 'coverage', 'node_modules'].includes(entry.name)
        ? []
        : collect(path)
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')
      ? [path]
      : []
  })
}
const files = [
  ...['.github', 'apps', 'docs', 'examples', 'packages', 'scripts'].flatMap(
    collect,
  ),
  ...readdirSync('.').filter((name) => name.endsWith('.ts')),
]
type Implementation =
  | ts.FunctionDeclaration
  | ts.MethodDeclaration
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration
  | ts.FunctionExpression
  | ts.ArrowFunction

/**
 * Identify direct throws and returned values without inheriting nested callbacks’ contracts.
 * @param fn - Function being documented.
 * @returns Whether a result and explicit error description are required.
 */
function requirements(fn: Implementation) {
  let returns = false,
    throws = false
  /**
   * Inspect a statement in the current lexical function.
   * @param node - Syntax node reached during traversal.
   */
  function inspect(node: ts.Node) {
    if (ts.isFunctionLike(node)) return
    if (ts.isReturnStatement(node) && node.expression) returns = true
    if (ts.isThrowStatement(node)) throws = true
    ts.forEachChild(node, inspect)
  }
  if (fn.body && ts.isBlock(fn.body)) inspect(fn.body)
  else returns = true
  return { returns, throws }
}

/**
 * Check named declarations and function-valued properties including local helpers.
 * @param source - Parsed TypeScript module with parent links.
 * @returns Locations of missing descriptions, parameters, results or errors.
 */
function missingDocumentation(source: ts.SourceFile) {
  const gaps: string[] = []
  if (
    !/^(?:#![^\n]*\n|\/\/ @vitest-environment [^\n]*\n)?\s*\/\*\* @file [^\s*]/.test(
      source.text,
    )
  )
    gaps.push(source.fileName + ' @file')
  /**
   * Match a declaration to its nearest JSDoc and compare parameter names in order.
   * @param node - Declaration carrying the documentation.
   * @param fn - Callable supplying the implementation signature.
   */
  function check(node: ts.Node, fn: Implementation) {
    const doc = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc).at(-1)
    const location =
      source.fileName +
      '#' +
      String(
        source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      )
    if (!doc?.comment) {
      gaps.push(location + ' description')
      return
    }
    const tags = Array.from(doc.tags ?? [])
    const parameters = tags.filter(ts.isJSDocParameterTag)
    const names = parameters.map((tag) => tag.name.getText(source))
    if (new Set(names).size !== names.length)
      gaps.push(location + ' duplicate @param')
    for (const [index, p] of fn.parameters.entries()) {
      const tag = parameters[index]
      if (
        !tag?.comment ||
        (ts.isIdentifier(p.name) && p.name.text !== tag.name.getText(source))
      )
        gaps.push(location + ' @param ' + p.name.getText(source))
    }
    if (parameters.length !== fn.parameters.length)
      gaps.push(location + ' parameter count')
    const { returns, throws } = requirements(fn)
    if (returns && !tags.some((tag) => ts.isJSDocReturnTag(tag) && tag.comment))
      gaps.push(location + ' @returns')
    if (throws && !tags.some((tag) => ts.isJSDocThrowsTag(tag) && tag.comment))
      gaps.push(location + ' @throws')
  }
  /**
   * Find named implementations while leaving anonymous inline callbacks with their enclosing operation.
   * @param node - Current syntax node.
   */
  function visit(node: ts.Node) {
    if (
      ts.isInterfaceDeclaration(node) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
      !ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc).at(-1)?.comment
    )
      gaps.push(source.fileName + ' interface ' + node.name.text)
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isMethodDeclaration(node) ||
        ts.isGetAccessorDeclaration(node) ||
        ts.isSetAccessorDeclaration(node)) &&
      node.body
    )
      check(node, node)
    if (
      (ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node)) &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) ||
        ts.isFunctionExpression(node.initializer))
    ) {
      check(
        ts.isVariableDeclaration(node) ? node.parent.parent : node,
        node.initializer,
      )
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return gaps
}

test('every source module and named implementation documents its contract', () => {
  const gaps = files.flatMap((path) =>
    missingDocumentation(
      ts.createSourceFile(
        path,
        readFileSync(path, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      ),
    ),
  )
  expect(gaps).toEqual([])
})
test('the audit identifies stale names and missing result and failure contracts', () => {
  const invalid = ts.createSourceFile(
    'bad.ts',
    '/** Example. @param old - Old value. */\nfunction f(value:string){if(!value)throw Error();return value}',
    ts.ScriptTarget.Latest,
    true,
  )
  expect(missingDocumentation(invalid)).toEqual([
    'bad.ts @file',
    'bad.ts#2 @param value',
    'bad.ts#2 @returns',
    'bad.ts#2 @throws',
  ])
})
test('the audit rejects repeated destructured parameter names', () => {
  const invalid = ts.createSourceFile(
    'duplicate.ts',
    '/** @file Example. */\n/** Example. @param options - Input. @param options - Output. */\nfunction f({x}:{x:string},options:string){}',
    ts.ScriptTarget.Latest,
    true,
  )
  expect(missingDocumentation(invalid)).toContain(
    'duplicate.ts#3 duplicate @param',
  )
})
test('domain guides explain purpose, structure, expectations and usage', () => {
  const gaps: string[] = []
  for (const dir of domains) {
    const path = join(dir, 'README.md')
    const body = existsSync(path) ? readFileSync(path, 'utf8') : ''
    if (!body.includes('**Check from root** · `pnpm '))
      gaps.push(path + ' check')
    for (const heading of ['Purpose', 'Structure', 'Expectations', 'Example']) {
      if (!new RegExp('^## ' + heading + '\\s+[^#\\s]', 'm').test(body))
        gaps.push(path + ' ' + heading)
    }
  }
  expect(gaps).toEqual([])
})
test('covers exported interfaces and accessors in addition to named functions', () => {
  const input = ts.createSourceFile(
    'sample.ts',
    '/** @file Example. */\nexport interface Sample{}\nconst s={get value(){return 1}}',
    ts.ScriptTarget.Latest,
    true,
  )
  expect(missingDocumentation(input)).toEqual([
    'sample.ts interface Sample',
    'sample.ts#3 description',
  ])
})
test('the agent guide, folder routes and reference links resolve locally', () => {
  const documents = new Set([
    'README.md',
    'llm.txt',
    ...Array.from(domains, (dir) => join(dir, 'README.md')),
    ...readdirSync('docs')
      .filter((name) => name.endsWith('.md'))
      .map((name) => join('docs', name)),
  ])
  const broken: string[] = []
  for (const file of documents) {
    const body = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '')
    for (const [, url] of body.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (!url || /^\w+:/.test(url)) continue
      const [name, anchor] = url.split('#')
      const target = name ? join(dirname(file), name) : file
      if (!existsSync(target)) broken.push(file + ' → ' + url)
      else if (anchor && extname(target) === '.md') {
        const headings = Array.from(
          readFileSync(target, 'utf8').matchAll(/^#+ (.+)$/gm),
          (m) =>
            String(m[1])
              .toLowerCase()
              .replace(/[^\w -]/g, '')
              .replaceAll(' ', '-'),
        )
        if (!headings.includes(anchor)) broken.push(file + ' → ' + url)
      }
    }
  }
  expect(broken).toEqual([])
})
