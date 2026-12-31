/** @file Test Mastra step directory and export conventions. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import ts from 'typescript'

describe('mastra-conventions.ts', () => {
  /**
   * Parse a step module without executing it.
   * @param path - Source filename.
   * @returns TypeScript syntax tree.
   * @throws When the source cannot be read.
   */
  function parse(path: string) {
    return ts.createSourceFile(
      path,
      readFileSync(path, 'utf8'),
      ts.ScriptTarget.Latest,
    )
  }

  /**
   * Identify every local name used for the imported step factory.
   * @param source - Parsed workflow source.
   * @returns Names available for direct or namespaced calls.
   */
  function stepFactories(source: ts.SourceFile) {
    return new Set(
      source.statements.filter(isWorkflowImport).flatMap(factoryNames),
    )
  }

  /**
   * Recognize an import of the Mastra workflow module.
   * @param statement - Top-level statement.
   * @returns Whether the statement imports from the workflow package entry.
   */
  function isWorkflowImport(
    statement: ts.Statement,
  ): statement is ts.ImportDeclaration {
    return (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === '@mastra/core/workflows'
    )
  }

  /**
   * List the local names that a workflow import gives the step factory.
   * @param statement - Import of the workflow module.
   * @returns Callee texts for direct or namespaced calls.
   */
  function factoryNames(statement: ts.ImportDeclaration) {
    const names = statement.importClause?.namedBindings
    return names ? bindingNames(names) : []
  }

  /**
   * Resolve the factory through a namespace or through named and aliased bindings.
   * @param names - Namespace import or named import list.
   * @returns Callee texts for the step factory.
   */
  function bindingNames(names: ts.NamedImportBindings) {
    if (ts.isNamespaceImport(names)) return [names.name.text + '.createStep']
    return names.elements
      .filter((name) => (name.propertyName ?? name.name).text === 'createStep')
      .map((name) => name.name.text)
  }

  /**
   * Find the `id` member of a step configuration object.
   * @param config - First factory argument, if any.
   * @param source - Parsed module.
   * @returns The member named `id`, or undefined without an object literal.
   */
  function idProperty(config: ts.Node | undefined, source: ts.SourceFile) {
    if (!config || !ts.isObjectLiteralExpression(config)) return undefined
    return config.properties.find(
      (property) => property.name?.getText(source) === 'id',
    )
  }

  /**
   * Read the value assigned to a configuration member.
   * @param member - Object literal member, if any.
   * @returns The assigned expression, or undefined for shorthand and methods.
   */
  function assigned(member: ts.Node | undefined) {
    return member && ts.isPropertyAssignment(member)
      ? member.initializer
      : undefined
  }

  /**
   * Read the literal identifier of one step factory call.
   * @param call - Step factory call.
   * @param source - Parsed module.
   * @returns The step ID.
   * @throws If the ID is computed or missing.
   */
  function literalId(call: ts.CallExpression, source: ts.SourceFile) {
    const value = assigned(idProperty(call.arguments[0], source))
    if (!value || !ts.isStringLiteral(value))
      throw Error('Use a literal step ID in ' + source.fileName)
    return value.text
  }

  /**
   * Read the module that a barrel statement re-exports.
   * @param statement - Top-level barrel statement.
   * @returns The module specifier, or undefined for other statements.
   */
  function specifier(statement: ts.Statement) {
    return ts.isExportDeclaration(statement)
      ? statement.moduleSpecifier
      : undefined
  }

  /**
   * Require a barrel statement to be a re-export and name its module.
   * @param statement - Top-level barrel statement.
   * @param barrel - Parsed barrel module.
   * @returns The re-exported module name.
   * @throws If the barrel declares anything of its own.
   */
  function reexport(statement: ts.Statement, barrel: ts.SourceFile) {
    const module = specifier(statement)
    if (!module || !ts.isStringLiteral(module))
      throw Error(`Only re-exports are allowed in ${barrel.fileName}`)
    return module.text
  }
  /**
   * Resolve literal step IDs while respecting import aliases.
   * @param source - Parsed module.
   * @returns Step IDs in declaration order.
   * @throws If an ID is computed or missing.
   */
  function stepIds(source: ts.SourceFile) {
    const factories = stepFactories(source)
    const ids: string[] = []
    /**
     * Inspect native step factory calls.
     * @param node - Syntax node.
     * @throws If a factory lacks a literal identifier.
     */
    function visit(node: ts.Node) {
      if (
        ts.isCallExpression(node) &&
        factories.has(node.expression.getText(source))
      )
        ids.push(literalId(node, source))
      ts.forEachChild(node, visit)
    }
    visit(source)
    return ids
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('steps', () => {
    it('should declare one named Mastra step with input and output schemas', () => {
      const sources = ['apps', 'packages'].flatMap((root) =>
        ts.sys.readDirectory(
          root,
          ['.ts'],
          ['**/*.test.ts', '**/*.d.ts'],
          ['*/src/**/*.ts'],
        ),
      )
      let count = 0
      for (const { path, ids } of sources
        .map((path) => ({ path, ids: stepIds(parse(path)) }))
        .filter((item) => item.ids.length || item.path.endsWith('/step.ts'))) {
        count++
        expect(path).toMatch(
          /\/mastra\/workflows\/[^/]+\/steps\/[^/]+\/step\.ts$/,
        )
        const folder = dirname(path)
        expect(ids, path).toEqual([basename(folder)])
        expect(ids[0]).toMatch(/^[a-z]+(?:-[a-z0-9]+)+$/)
        const barrel = parse(join(folder, 'index.ts'))
        const exports = barrel.statements.map((statement) =>
          reexport(statement, barrel),
        )
        for (const name of ['step', 'inputs.schema', 'outputs.schema']) {
          expect(exports, barrel.fileName).toContain(`./${name}.js`)
          expect(ts.sys.fileExists(join(folder, name + '.ts')), path).toBe(true)
        }
      }
      expect(count).toBeGreaterThan(0)
    })
  })
})
