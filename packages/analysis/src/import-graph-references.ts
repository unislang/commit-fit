/** @file Collect literal runtime module requests from one parsed source without loading it. */
import * as ast from '@babel/types'
import type { ScriptSyntax } from '@commit-fit/domain'
import { parseModule } from './patch-signals.js'

/** Module loading mechanism at a call site. */
export enum RequestKind {
  Import = 'import',
  Require = 'require',
}
/** Distinct requested specifiers, grouped by loading mechanism. */
export type Requests = Record<RequestKind, Set<string>>
/** Literal requests of one module and its count of computed requests. */
export type References = { imports: Requests; computed: number }
type ReExport = ast.ExportAllDeclaration | ast.ExportNamedDeclaration

/**
 * Check whether an import declaration binds at least one runtime value.
 * @param node - Import declaration.
 * @returns False for `import type` and for lists of type-only specifiers.
 */
function importsValue(node: ast.ImportDeclaration) {
  if (node.importKind === 'type') return false
  return (
    !node.specifiers.length ||
    node.specifiers.some(
      (s) => !ast.isImportSpecifier(s) || s.importKind !== 'type',
    )
  )
}

/**
 * Check whether an export declaration forwards at least one runtime value.
 * @param node - Export declaration.
 * @returns False for `export type` and for lists of type-only specifiers.
 */
function exportsValue(node: ReExport) {
  if (node.exportKind === 'type') return false
  return (
    ast.isExportAllDeclaration(node) ||
    node.specifiers.some(
      (s) => !ast.isExportSpecifier(s) || s.exportKind !== 'type',
    )
  )
}

/**
 * Read the module of a static value import.
 * @param node - Parsed node from a module.
 * @returns The requested module, or undefined for other nodes and type-only imports.
 */
function importedSource(node: ast.Node) {
  return ast.isImportDeclaration(node) && importsValue(node)
    ? node.source.value
    : undefined
}

/**
 * Read the module of a value re-export.
 * @param node - Export declaration.
 * @returns The requested module, or undefined for local and type-only exports.
 */
function forwardedSource(node: ReExport) {
  return node.source && exportsValue(node) ? node.source.value : undefined
}

/**
 * Find a static value import or re-export and skip type-only declarations.
 * @param node - Parsed node from a module.
 * @returns The requested module when this declaration creates a runtime edge.
 */
function staticDependency(node: ast.Node) {
  if (ast.isExportAllDeclaration(node) || ast.isExportNamedDeclaration(node))
    return forwardedSource(node)
  return importedSource(node)
}

/**
 * Name the loading mechanism of a call by its callee.
 * @param callee - Called expression.
 * @returns The request kind, or undefined for an unrelated call.
 */
function requestKind(callee: ast.Node) {
  if (ast.isImport(callee)) return RequestKind.Import
  return ast.isIdentifier(callee, { name: 'require' })
    ? RequestKind.Require
    : undefined
}

/**
 * Record the literal target of a dynamic import or require, or count a computed one.
 * @param found - Requests collected so far, extended in place.
 * @param node - Call expression from the module.
 */
function recordCall(found: References, node: ast.CallExpression) {
  const kind = requestKind(node.callee)
  if (!kind) return
  const target = node.arguments[0]
  if (ast.isStringLiteral(target)) found.imports[kind].add(target.value)
  else found.computed++
}

/**
 * Identify literal runtime dependencies, omitting explicitly type-only edges.
 * @param body - Module source from Git.
 * @param syntax - Configured compiler dialect.
 * @returns Unique imports and count of computed requests.
 * @throws For unsupported syntax or excessive nesting.
 */
export function references(body: string, syntax: ScriptSyntax): References {
  const found: References = {
    imports: { import: new Set(), require: new Set() },
    computed: 0,
  }
  ast.traverseFast(parseModule(body, syntax), (node) => {
    const dependency = staticDependency(node)
    if (dependency !== undefined) found.imports.import.add(dependency)
    if (ast.isCallExpression(node)) recordCall(found, node)
  })
  return found
}
