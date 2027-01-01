/** @file Enforce workspace imports, application layering, the command folder layout and an acyclic module graph including type imports. */

import { describe, it, expect } from 'vitest'
import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import ts from 'typescript'
import { cyclicComponents } from '@commit-fit/analysis'
import { isObject } from './is-object.js'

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
    const found: Reference[] = []
    /**
     * Include literal module references regardless of lexical depth.
     * @param node - Syntax node.
     */
    function visit(node: ts.Node) {
      found.push(...declarationReference(node), ...callReference(node, file))
      ts.forEachChild(node, visit)
    }
    visit(file)
    return found
  }

  type Reference = { name: string; types: boolean }

  /**
   * Read a module name that is written as a string literal.
   * @param node - Module specifier or first call argument, if any.
   * @returns The literal text, or nothing for a computed or missing name.
   */
  function literal(node: ts.Node | undefined) {
    return node && ts.isStringLiteral(node) ? [node.text] : []
  }

  /**
   * Tell a declaration-only import or export from a runtime one.
   * @param node - Import or export declaration.
   * @returns Whether the declaration is erased at runtime.
   */
  function typesOnly(node: ts.ImportDeclaration | ts.ExportDeclaration) {
    if (ts.isExportDeclaration(node)) return node.isTypeOnly
    return node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
  }

  /**
   * Read the module named by a static import or a re-export.
   * @param node - Syntax node.
   * @returns The reference, or nothing for other syntax.
   */
  function declarationReference(node: ts.Node): Reference[] {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
      return []
    const types = typesOnly(node)
    return literal(node.moduleSpecifier).map((name) => ({ name, types }))
  }

  /**
   * Recognize a dynamic import or a CommonJS require call.
   * @param node - Call expression.
   * @param file - Module that contains the call.
   * @returns Whether the call loads a module.
   */
  function loads(node: ts.CallExpression, file: ts.SourceFile) {
    return (
      node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      node.expression.getText(file) === 'require'
    )
  }

  /**
   * Read the module named by a dynamic import or a require call.
   * @param node - Syntax node.
   * @param file - Module that contains the node.
   * @returns The runtime reference, or nothing for other syntax.
   */
  function callReference(node: ts.Node, file: ts.SourceFile): Reference[] {
    if (!ts.isCallExpression(node) || !loads(node, file)) return []
    return literal(node.arguments[0]).map((name) => ({ name, types: false }))
  }

  /**
   * Read the export map of a parsed package manifest.
   * @param manifest - Parsed package.json content.
   * @returns The `exports` value, or undefined when the manifest has none.
   */
  function exportsOf(manifest: unknown): unknown {
    return isObject(manifest) && 'exports' in manifest
      ? manifest.exports
      : undefined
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
    const entries = exportsOf(manifest)
    return isObject(entries) && './' + subpath in entries
  }

  /**
   * Check that a package or application declares a workspace dependency.
   * @param owner - Importing package root.
   * @param dependency - Imported package directory under packages.
   * @returns Whether the dependency direction is permitted.
   */
  function allowed(owner: string, dependency: string) {
    return Boolean(dependencies[owner]?.includes(dependency))
  }

  /**
   * Check that an import stays on a package's public entries.
   * @param dependency - Imported package directory under packages.
   * @param subpath - Entry after the package name, or an empty string for the root.
   * @returns Whether the root or a published subpath is imported.
   */
  function published(dependency: string, subpath: string) {
    return !subpath || exported(dependency, subpath)
  }

  /**
   * Name the source module behind a package entry.
   * @param subpath - Entry after the package name, or an empty string for the root.
   * @returns The subpath, or the barrel for the package root.
   */
  function entry(subpath: string) {
    return subpath || 'index'
  }

  /**
   * Resolve an import of a workspace package to its source entry.
   * @param file - Importing source path.
   * @param specifier - Module name beginning with the workspace scope.
   * @param owner - Importing package root.
   * @returns Source path of the imported entry.
   * @throws For an undeclared dependency or an unpublished subpath.
   */
  function resolvePackage(file: string, specifier: string, owner: string) {
    const parts = specifier.slice('@commit-fit/'.length).split('/')
    const dependency = parts.slice(0, 1).join('')
    const subpath = parts.slice(1).join('/')
    if (!allowed(owner, dependency) || !published(dependency, subpath))
      throw Error(file + ' cannot import ' + specifier)
    return 'packages/' + dependency + '/src/' + entry(subpath) + '.ts'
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
    if (specifier.startsWith('@commit-fit/'))
      return resolvePackage(file, specifier, owner)
    if (!specifier.startsWith('.')) return ''
    return resolveRelative(file, specifier, owner)
  }

  /**
   * Resolve a relative import inside the importing package and check its layer.
   * @param file - Importing source path.
   * @param specifier - Relative module name.
   * @param owner - Importing package root.
   * @returns Source path of the imported module.
   * @throws When the path leaves the package or points back into a dependent layer.
   */
  function resolveRelative(file: string, specifier: string, owner: string) {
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
    const rule = layerRules.find((item) => item.broken(file, target, owner))
    if (rule) throw Error(rule.message + (rule.named ? target : ''))
  }

  /**
   * Detect a CLI service that imports a command module.
   * @param file - Importing source path.
   * @param target - Resolved target in the same package.
   * @returns Whether a module other than the entry point or a command reaches a command.
   */
  function serviceToCommand(file: string, target: string) {
    return (
      target.startsWith('apps/cli/src/commands/') &&
      file !== 'apps/cli/src/index.ts' &&
      !file.includes('/commands/')
    )
  }

  /**
   * Detect an import of a command's registration module from outside its folder.
   * @param file - Importing source path.
   * @param target - Resolved target in the same package.
   * @returns Whether another folder bypasses the command's barrel.
   */
  function pastCommandBarrel(file: string, target: string) {
    return (
      target.startsWith('apps/cli/src/commands/') &&
      target.endsWith('/command.ts') &&
      posix.dirname(file) !== posix.dirname(target)
    )
  }

  /**
   * Detect an internal module that imports its package's public barrel.
   * @param file - Importing source path.
   * @param target - Resolved target in the same package.
   * @param owner - Package root.
   * @returns Whether another module of the package reaches the barrel.
   */
  function ownBarrel(file: string, target: string, owner: string) {
    return target === owner + '/src/index.ts' && file !== target
  }

  /**
   * Detect a presentation module that imports an I/O module.
   * @param file - Importing source path.
   * @param target - Resolved target in the same package.
   * @returns Whether presentation reaches output, logging or scanning.
   */
  function presentationToIo(file: string, target: string) {
    return (
      file.endsWith('/presentation.ts') &&
      /\/(?:output|logger|repository-scan)\.ts$/.test(target)
    )
  }

  /**
   * Detect shared browser UI that imports from outside the shared folder.
   * @param file - Importing source path.
   * @param target - Resolved target in the same package.
   * @returns Whether shared UI depends on a feature or the application.
   */
  function sharedToOutside(file: string, target: string) {
    return (
      file.includes('/browser/shared/') && !target.includes('/browser/shared/')
    )
  }

  /**
   * Detect an import into the browser application layer from outside it.
   * @param file - Importing source path.
   * @param target - Resolved target in the same package.
   * @returns Whether the import crosses into the application folder.
   */
  function entersApplication(file: string, target: string) {
    return (
      target.includes('/browser/application/') &&
      !file.includes('/browser/application/')
    )
  }

  /**
   * Detect a lower-level browser module that imports the application or its entry point.
   * @param file - Importing source path.
   * @param target - Resolved target in the same package.
   * @returns Whether a module other than the entry point depends on the application.
   */
  function towardApplication(file: string, target: string) {
    return (
      !file.endsWith('/browser/main.ts') &&
      (target.endsWith('/browser/main.ts') || entersApplication(file, target))
    )
  }

  const layerRules = [
    {
      broken: serviceToCommand,
      message: 'A CLI service cannot depend on a command',
      named: false,
    },
    {
      broken: pastCommandBarrel,
      message: 'Import a command through its barrel, not ',
      named: true,
    },
    {
      broken: ownBarrel,
      message: 'Internal module imports its own public barrel',
      named: false,
    },
    {
      broken: presentationToIo,
      message: 'Presentation cannot perform I/O',
      named: false,
    },
    {
      broken: sharedToOutside,
      message: 'Shared UI must be independent',
      named: false,
    },
    {
      broken: towardApplication,
      message: 'Application dependency ',
      named: true,
    },
  ]

  const commandRoot = 'apps/cli/src/commands'

  /**
   * List every folder beneath the CLI command root, at any depth.
   * @returns Folder paths with forward slashes.
   * @throws If the command root cannot be read.
   */
  function commandFolders() {
    return readdirSync(commandRoot, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) =>
        posix.join(entry.parentPath.replaceAll('\\', '/'), entry.name),
      )
  }

  /**
   * Name the registration module and barrel that a command folder lacks.
   * @param folder - Command folder path.
   * @param exists - Lookup that tells whether a path is present.
   * @returns Paths of the missing modules.
   */
  function missingModules(folder: string, exists: (path: string) => boolean) {
    return ['command.ts', 'index.ts']
      .map((name) => folder + '/' + name)
      .filter((path) => !exists(path))
  }

  /**
   * Tell a re-export of the sibling command module from any other statement.
   * @param statement - Top-level barrel statement.
   * @returns Whether the statement re-exports from the command module.
   */
  function exportsCommand(statement: ts.Statement) {
    return (
      ts.isExportDeclaration(statement) &&
      literal(statement.moduleSpecifier).includes('./command.js')
    )
  }

  /**
   * List what a command barrel holds besides re-exports of its command module.
   * @param path - Barrel path.
   * @param text - Barrel source text.
   * @returns Stray statements with their path, or a note for an empty barrel.
   */
  function barrelStrays(path: string, text: string) {
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
    if (!file.statements.length) return [path + ' · no re-export']
    return file.statements
      .filter((statement) => !exportsCommand(statement))
      .map((statement) => path + ' · ' + statement.getText(file))
  }

  describe('commandFolders', () => {
    it('should find top-level commands and nested subcommands', () => {
      const folders = commandFolders()
      expect(folders).toContain(commandRoot + '/scan')
      expect(folders).toContain(commandRoot + '/github/scan')
      expect(folders.filter((folder) => folder.includes('\\'))).toEqual([])
    })
  })

  describe('missingModules', () => {
    it('should find a registration module and a barrel in every command folder', () => {
      expect(
        commandFolders().flatMap((folder) =>
          missingModules(folder, existsSync),
        ),
      ).toEqual([])
    })
    it.each([
      [['command.ts'], ['commands/new/index.ts']],
      [['index.ts'], ['commands/new/command.ts']],
      [[], ['commands/new/command.ts', 'commands/new/index.ts']],
      [['command.ts', 'index.ts'], []],
    ])('should report a folder holding %j', (present, expected) => {
      const paths = new Set(present.map((name) => 'commands/new/' + name))
      expect(missingModules('commands/new', (path) => paths.has(path))).toEqual(
        expected,
      )
    })
  })

  describe('barrelStrays', () => {
    it('should find only re-exports of the command module in every command barrel', () => {
      const barrels = commandFolders().map((folder) => folder + '/index.ts')
      expect(barrels.length).toBeGreaterThan(0)
      expect(
        barrels.flatMap((path) =>
          barrelStrays(path, readFileSync(path, 'utf8')),
        ),
      ).toEqual([])
    })
    it('should accept value and type re-exports of the command module', () => {
      expect(
        barrelStrays(
          'index.ts',
          "export { registerScan } from './command.js'\nexport type { Options } from './command.js'",
        ),
      ).toEqual([])
    })
    it.each([
      ['', 'no re-export'],
      [
        "export { limits } from '../scan-limits.js'",
        "export { limits } from '../scan-limits.js'",
      ],
      ["import { a } from './command.js'", "import { a } from './command.js'"],
      ['export const registered = 1', 'export const registered = 1'],
      ['export {}', 'export {}'],
    ])('should report the barrel %j', (text, stray) => {
      expect(barrelStrays('index.ts', text)).toEqual(['index.ts · ' + stray])
    })
  })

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
      ['config', './commands/scan/index.js'],
      ['options', './index.js'],
      ['presentation', './logger.js'],
    ])('should reject a reversed %s dependency', (source, target) => {
      expect(() => resolveImport(`apps/cli/src/${source}.ts`, target)).toThrow()
    })
    it.each([
      ['apps/cli/src/index.ts', './commands/scan/command.js'],
      ['apps/cli/src/commands/github/command.ts', './scan/command.js'],
      ['apps/cli/src/commands/github/scan/command.ts', '../command.js'],
      ['apps/cli/src/commands/portfolio/command.ts', '../scan/command.js'],
    ])('should reject %s reaching past a barrel to %s', (file, target) => {
      expect(() => resolveImport(file, target)).toThrow(
        'Import a command through its barrel, not apps/cli/src/commands/',
      )
    })
    it.each([
      [
        'apps/cli/src/index.ts',
        './commands/scan/index.js',
        'apps/cli/src/commands/scan/index.ts',
      ],
      [
        'apps/cli/src/commands/scan/index.ts',
        './command.js',
        'apps/cli/src/commands/scan/command.ts',
      ],
      [
        'apps/cli/src/commands/github/command.ts',
        './scan/index.js',
        'apps/cli/src/commands/github/scan/index.ts',
      ],
    ])('should let %s import %s', (file, target, resolved) => {
      expect(resolveImport(file, target)).toBe(resolved)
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
