/** @file Test Mastra step directory and export conventions. */

import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import ts from 'typescript'
import { expect, test } from 'vitest'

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
 * Resolve literal step IDs while respecting import aliases.
 * @param source - Parsed module.
 * @returns Step IDs in declaration order.
 * @throws If an ID is computed or missing.
 */
function stepIds(source: ts.SourceFile) {
  const factories = new Set<string>()
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== '@mastra/core/workflows'
    )
      continue
    const names = statement.importClause?.namedBindings
    if (!names) continue
    if (ts.isNamespaceImport(names))
      factories.add(names.name.text + '.createStep')
    else
      for (const name of names.elements)
        if ((name.propertyName ?? name.name).text === 'createStep')
          factories.add(name.name.text)
  }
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
    ) {
      const config = node.arguments[0]
      const id =
        config &&
        ts.isObjectLiteralExpression(config) &&
        config.properties.find(
          (property) => property.name?.getText(source) === 'id',
        )
      if (
        !id ||
        !ts.isPropertyAssignment(id) ||
        !ts.isStringLiteral(id.initializer)
      )
        throw Error('Use a literal step ID in ' + source.fileName)
      ids.push(id.initializer.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return ids
}

test('each module defines one named Mastra step with schemas and an export-only barrel', () => {
  const sources = ['apps', 'packages'].flatMap((root) =>
    ts.sys.readDirectory(
      root,
      ['.ts'],
      ['**/*.test.ts', '**/*.d.ts'],
      ['*/src/**/*.ts'],
    ),
  )
  let count = 0
  for (const path of sources) {
    const ids = stepIds(parse(path))
    if (!ids.length && !path.endsWith('/step.ts')) continue
    count++
    expect(path).toMatch(/\/mastra\/workflows\/[^/]+\/steps\/[^/]+\/step\.ts$/)
    const folder = dirname(path)
    expect(ids, path).toEqual([basename(folder)])
    expect(ids[0]).toMatch(/^[a-z]+(?:-[a-z0-9]+)+$/)
    const barrel = parse(join(folder, 'index.ts'))
    const exports = barrel.statements.map((statement) => {
      if (
        !ts.isExportDeclaration(statement) ||
        !statement.moduleSpecifier ||
        !ts.isStringLiteral(statement.moduleSpecifier)
      )
        throw Error(`Only re-exports are allowed in ${barrel.fileName}`)
      return statement.moduleSpecifier.text
    })
    for (const name of ['step', 'inputs.schema', 'outputs.schema']) {
      expect(exports, barrel.fileName).toContain(`./${name}.js`)
      expect(ts.sys.fileExists(join(folder, name + '.ts')), path).toBe(true)
    }
  }
  expect(count).toBeGreaterThan(0)
})
