/** @file Enforce workspace imports, application layering and an acyclic module graph including type imports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { globSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import ts from 'typescript'
import { cyclicComponents } from '@commit-fit/analysis'

describe('architecture.ts', () => {
  const dependencies: Record<string, readonly string[]> = {
    'apps/cli': [
      'ai',
      'analysis',
      'composition',
      'dashboard',
      'domain',
      'git',
      'i18n',
      'replay',
      'reporting',
    ],
    'packages/domain': [],
    'packages/i18n': [],
    'packages/composition': [],
    'packages/ai': ['domain'],
    'packages/analysis': ['domain'],
    'packages/git': ['domain'],
    'packages/reporting': ['domain', 'i18n'],
    'packages/dashboard': ['domain', 'i18n', 'reporting'],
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
   * Check that a workspace package publishes a subpath entry.
   * @param name - Package directory under packages.
   * @param subpath - Entry after the package name, such as `tree-sitter`.
   * @returns True when the package manifest exports the subpath.
   */
  function exported(name: string, subpath: string) {
    const manifest: unknown = JSON.parse(
      readFileSync('packages/' + name + '/package.json', 'utf8'),
    )
    return (
      typeof manifest === 'object' &&
      manifest !== null &&
      'exports' in manifest &&
      typeof manifest.exports === 'object' &&
      manifest.exports !== null &&
      './' + subpath in manifest.exports
    )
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
      const [dependency = '', ...rest] = specifier
        .slice('@commit-fit/'.length)
        .split('/')
      const subpath = rest.join('/')
      if (
        !dependencies[owner]?.includes(dependency) ||
        (subpath && !exported(dependency, subpath))
      )
        throw Error(file + ' cannot import ' + specifier)
      return 'packages/' + dependency + '/src/' + (subpath || 'index') + '.ts'
    }
    if (!specifier.startsWith('.')) return ''
    const target = posix
      .join(posix.dirname(file), specifier)
      .replace(/\.js$/, '.ts')
    if (!target.startsWith(owner + '/src/'))
      throw Error('Cross-package path ' + target)
    checkLayers(file, target, owner)
    return target
  }

  /**
   * Check local imports between presentation, application and core modules.
   * @param file - Importing source path.
   * @param target - Resolved target in the same package.
   * @param owner - Package root.
   * @throws If an import points back into a dependent layer.
   */
  function checkLayers(file: string, target: string, owner: string) {
    if (
      target.startsWith('apps/cli/src/commands/') &&
      file !== 'apps/cli/src/index.ts' &&
      !file.includes('/commands/')
    )
      throw Error('A CLI service cannot depend on a command')
    if (target === owner + '/src/index.ts' && file !== target)
      throw Error('Internal module imports its own public barrel')
    if (
      file.endsWith('/presentation.ts') &&
      /\/(?:output|logger|repository-scan)\.ts$/.test(target)
    )
      throw Error('Presentation cannot perform I/O')
    if (
      file.includes('/browser/shared/') &&
      !target.includes('/browser/shared/')
    )
      throw Error('Shared UI must be independent')
    if (
      !file.endsWith('/browser/main.ts') &&
      (target.endsWith('/browser/main.ts') ||
        (target.includes('/browser/application/') &&
          !file.includes('/browser/application/')))
    )
      throw Error('Application dependency ' + target)
  }
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('cyclicComponents', () => {
    it('should reject circular and forbidden runtime and type dependencies', () => {
      const graph = new Map<string, Set<string>>()
      const files = globSync([
        'packages/*/src/**/*.ts',
        'apps/*/src/**/*.ts',
      ]).filter((file) => !file.endsWith('.test.ts') && !file.endsWith('.d.ts'))
      for (const original of files) {
        const path = original.replaceAll('\\', '/')
        expect(
          dependencies[path.split('/').slice(0, 2).join('/')],
        ).toBeDefined()
        const refs = imports(path, readFileSync(original, 'utf8'))
        graph.set(
          path,
          new Set(
            refs.flatMap((ref) => {
              const target = resolveImport(path, ref.name)
              return target ? [target] : []
            }),
          ),
        )
      }
      expect(graph.size).toBeGreaterThan(0)
      expect(cyclicComponents(graph)).toEqual([])
    })
  })

  describe('resolveImport', () => {
    it.each([
      ['config', './commands/scan.js'],
      ['options', './index.js'],
      ['presentation', './logger.js'],
    ])('should reject a reversed %s dependency', (source, target) => {
      expect(() => resolveImport(`apps/cli/src/${source}.ts`, target)).toThrow()
    })
    it('should reject cycles, back edges and private imports including type-only dependencies', () => {
      expect(
        cyclicComponents(
          new Map([
            ['a', new Set(['b'])],
            ['b', new Set(['a'])],
          ]),
        ),
      ).toEqual([['a', 'b']])
      const file = 'packages/domain/src/value.ts'
      for (const name of [
        '@commit-fit/dashboard',
        '@commit-fit/reporting/internal',
        '../../ai/src/index.js',
      ])
        expect(() => resolveImport(file, name)).toThrow()
      expect(() =>
        resolveImport('apps/cli/src/value.ts', '@commit-fit/analysis/internal'),
      ).toThrow()
      expect(
        resolveImport(
          'apps/cli/src/value.ts',
          '@commit-fit/analysis/tree-sitter',
        ),
      ).toBe('packages/analysis/src/tree-sitter.ts')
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
  })
})
