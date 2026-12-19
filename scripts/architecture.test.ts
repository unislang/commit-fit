/** @file Enforce workspace imports, application layering and an acyclic runtime module graph. */
import { globSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import ts from 'typescript'
import { test, expect } from 'vitest'

const dependencies: Record<string, readonly string[]> = {
  'apps/cli': [
    'ai',
    'analysis',
    'composition',
    'dashboard',
    'domain',
    'git',
    'replay',
    'reporting',
  ],
  'packages/domain': [],
  'packages/composition': [],
  'packages/ai': ['domain'],
  'packages/analysis': ['domain'],
  'packages/git': ['domain'],
  'packages/reporting': ['domain'],
  'packages/dashboard': ['domain', 'reporting'],
  'packages/replay': ['domain', 'composition', 'ai', 'analysis'],
}
/**
 * Identify static imports, dynamic imports and barrel exports, retaining type-only imports for boundary checks.
 * @param path - TypeScript module path.
 * @param text - Source text.
 * @returns References with runtime or declaration-only usage.
 */
function imports(path: string, text: string) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const found: { name: string; types: boolean }[] = []
  /**
   * Include literal module references regardless of lexical depth.
   * @param node - Syntax node.
   */
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const ref = node.moduleSpecifier
      if (ref && ts.isStringLiteral(ref))
        found.push({
          name: ref.text,
          types: ts.isExportDeclaration(node)
            ? node.isTypeOnly
            : node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword,
        })
    }
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(file) === 'require')
    ) {
      const ref = node.arguments[0]
      if (ref && ts.isStringLiteral(ref))
        found.push({ name: ref.text, types: false })
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return found
}
/**
 * Traverse every strongly connected dependency path and report the first backward edge.
 * @param graph - Resolved module adjacency.
 * @returns All observed cycles as readable paths.
 */
function cycles(graph: Map<string, string[]>) {
  const done = new Set<string>(),
    stack = new Set<string>(),
    errors: string[] = []
  /**
   * Visit a module once and track ancestors on the active search path.
   * @param node - Current file path.
   */
  function visit(node: string) {
    if (stack.has(node)) {
      errors.push([...stack, node].join(' → '))
      return
    }
    if (done.has(node)) return
    stack.add(node)
    for (const child of graph.get(node) ?? []) visit(child)
    stack.delete(node)
    done.add(node)
  }
  for (const key of graph.keys()) visit(key)
  return errors
}

/**
 * Enforce public package exports and disallow dependencies from lower-level UI modules back into the application.
 * @param file - Importing source path.
 * @param specifier - Literal module name.
 * @returns Repository destination, or an empty string for an external package.
 * @throws For a forbidden package or layer dependency.
 */
function resolveImport(file: string, specifier: string) {
  const owner = file.split('/').slice(0, 2).join('/')
  if (specifier.startsWith('@commit-fit/')) {
    const dependency = specifier.slice('@commit-fit/'.length)
    if (!dependencies[owner]?.includes(dependency))
      throw Error(file + ' cannot import ' + specifier)
    return 'packages/' + dependency + '/src/index.ts'
  }
  if (!specifier.startsWith('.')) return ''
  const target = posix
    .join(posix.dirname(file), specifier)
    .replace(/\.js$/, '.ts')
  if (!target.startsWith(owner + '/src/'))
    throw Error('Cross-package path ' + target)
  if (file.includes('/browser/shared/') && !target.includes('/browser/shared/'))
    throw Error('Shared UI must be independent')
  if (
    !file.endsWith('/browser/main.ts') &&
    (target.endsWith('/browser/main.ts') ||
      (target.includes('/browser/application/') &&
        !file.includes('/browser/application/')))
  )
    throw Error('Application dependency ' + target)
  return target
}

test('authored runtime modules have no circular or forbidden dependencies', () => {
  const graph = new Map<string, string[]>()
  const files = globSync([
    'packages/*/src/**/*.ts',
    'apps/*/src/**/*.ts',
  ]).filter((file) => !file.endsWith('.test.ts') && !file.endsWith('.d.ts'))
  for (const original of files) {
    const path = original.replaceAll('\\', '/')
    expect(dependencies[path.split('/').slice(0, 2).join('/')]).toBeDefined()
    const refs = imports(path, readFileSync(original, 'utf8'))
    graph.set(
      path,
      refs.flatMap((ref) => {
        const target = resolveImport(path, ref.name)
        return target && !ref.types ? [target] : []
      }),
    )
  }
  expect(graph.size).toBeGreaterThan(0)
  expect(cycles(graph)).toEqual([])
})
test('rejects cycles, back edges and private imports including type-only dependencies', () => {
  expect(
    cycles(
      new Map([
        ['a', ['b']],
        ['b', ['a']],
      ]),
    ),
  ).toEqual(['a → b → a'])
  const file = 'packages/domain/src/value.ts'
  for (const name of [
    '@commit-fit/dashboard',
    '@commit-fit/reporting/internal',
    '../../ai/src/index.js',
  ])
    expect(() => resolveImport(file, name)).toThrow()
  expect(() =>
    resolveImport(
      'packages/dashboard/src/browser/shared/module.ts',
      '../brief.js',
    ),
  ).toThrow()
  expect(() =>
    resolveImport(
      'packages/dashboard/src/browser/features/module.ts',
      '../application/routing.js',
    ),
  ).toThrow()
  expect(
    imports(
      file,
      "import type {A} from 'a'; export * from 'b'; void import('c'); require('d')",
    ),
  ).toEqual([
    { name: 'a', types: true },
    { name: 'b', types: false },
    { name: 'c', types: false },
    { name: 'd', types: false },
  ])
})
