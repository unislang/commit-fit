/** @file Read JSDoc contracts from tree-sitter nodes with the same rules as the Babel contract. */

import type { Node } from 'web-tree-sitter'
import type { Settings, SyntaxRole } from '@commit-fit/domain'
import type { FunctionContract } from './structure.js'

type Mode = Settings['analysis']['complexity']['documentation']

const declarations = new Set([
  'function_declaration',
  'generator_function_declaration',
])
const modifiers = new Set(['accessibility_modifier', 'override_modifier'])

/**
 * Read a node's parent, skipping parentheses that Babel would drop.
 * @param node - Syntax node.
 * @returns The nearest ancestor that is not a parenthesized expression.
 */
export function parentOf(node: Node) {
  let parent = node.parent
  while (parent?.type === 'parenthesized_expression') parent = parent.parent
  return parent
}

/**
 * Report whether a member is named with a private `#name`, which Babel models
 * as a separate node type that the documentation policy skips.
 * @param member - Method or class field.
 * @returns True for private members.
 */
function isPrivate(member: Node) {
  return (
    member.childForFieldName('name')?.type === 'private_property_identifier'
  )
}

/**
 * Read the closest JSDoc block before a node, skipping decorators.
 * @param owner - Callable or declaring statement.
 * @returns Normalized JSDoc text, excluding file headers and ordinary comments.
 */
function description(owner: Node) {
  let comment = owner.previousSibling
  while (comment?.type === 'decorator') comment = comment.previousSibling
  if (comment?.type !== 'comment' || !comment.text.startsWith('/**')) return ''
  const text = comment.text
    .slice(2, -2)
    .replace(/^\s*\*\s?/gm, '')
    .trim()
  return /^@(file|fileoverview)\b/.test(text) ? '' : text
}

/**
 * Choose the node whose comment documents a named local helper: the
 * declaration itself, a public method, or the object or class member that
 * holds it.
 * @param fn - Function, method or arrow that is not a variable initializer.
 * @returns The documented node, or undefined for anonymous callbacks and private members.
 */
function namedOwner(fn: Node) {
  if (declarations.has(fn.type)) return fn
  if (fn.type === 'method_definition') return isPrivate(fn) ? undefined : fn
  const parent = parentOf(fn)
  if (parent?.type === 'pair') return parent
  return parent?.type === 'public_field_definition' && !isPrivate(parent)
    ? parent
    : undefined
}

/**
 * Identify directly exported implementations and optionally named local helpers.
 * @param fn - Function, method or arrow.
 * @param mode - Selected documentation policy.
 * @returns The node carrying the comment, or nothing for excluded implementations.
 */
function owner(fn: Node, mode: Mode) {
  if (mode === 'off') return undefined
  const parent = parentOf(fn)
  const declarator = parent?.type === 'variable_declarator' ? parent : undefined
  const wrapper = declarator ? declarator.parent?.parent : parent
  if (wrapper?.type === 'export_statement') return wrapper
  if (mode !== 'named') return undefined
  return declarator ? declarator.parent : namedOwner(fn)
}

/**
 * Resolve defaults and rest syntax to their underlying parameter. A
 * TypeScript parameter property, such as `private x`, has no simple name.
 * @param param - One declared function input.
 * @returns A name when the underlying binding is a simple identifier.
 */
export function bindingName(param: Node) {
  if (param.type === 'identifier') return param.text
  if (
    param.children.some(
      ({ type }) => modifiers.has(type) || type === 'readonly',
    )
  )
    return undefined
  const pattern = param.childForFieldName('pattern')
  const inner =
    pattern?.type === 'rest_pattern' ? pattern.namedChildren[0] : pattern
  return inner?.type === 'identifier' ? inner.text : undefined
}

/**
 * Find the description and parameter names missing from a function's JSDoc.
 * @param text - Normalized JSDoc text.
 * @param params - Runtime parameter nodes.
 * @returns Missing description and `@param` entries.
 */
function missingEntries(text: string, params: readonly Node[]) {
  const missing = new Set<string>()
  if (!text || text.startsWith('@')) missing.add('description')
  const names = new Set(
    Array.from(
      text.matchAll(
        /(?:^|\s)@param\s+(?:\{[^}]*\}\s*)?\[?(?:\.\.\.)?([\w$]+)/g,
      ),
      (m) => m[1],
    ),
  )
  for (const param of params) {
    const name = bindingName(param)
    if (name && !names.has(name)) missing.add('@param ' + name)
  }
  return missing
}

/**
 * Report whether a node returns a value from the current function.
 * @param node - Node in the function's lexical scope.
 * @returns True for `return value` and expression-bodied arrows.
 */
function returnsValue(node: Node) {
  if (node.type === 'return_statement')
    return node.namedChildren.some(({ type }) => type !== 'comment')
  return (
    node.type === 'arrow_function' &&
    node.childForFieldName('body')?.type !== 'statement_block'
  )
}

/**
 * Read a function's JSDoc contract as the evaluator expects it.
 * @param fn - Function node.
 * @param params - Runtime parameter nodes.
 * @param mode - Which function declarations require JSDoc.
 * @returns Observer for nested nodes and missing documentation elements.
 */
export function treeSitterContract(
  fn: Node,
  params: readonly Node[],
  mode: Mode,
): FunctionContract<Node> {
  const target = owner(fn, mode)
  const text = target ? description(target) || description(fn) : ''
  const missing = target ? missingEntries(text, params) : new Set<string>()
  return {
    /**
     * Record the need for result or error documentation in this function.
     * @param node - Node in the current lexical scope.
     */
    observe(node) {
      if (!target) return
      if (returnsValue(node) && !/@returns?\b/.test(text))
        missing.add('@returns')
      if (node.type === 'throw_statement' && !/@throws?\b/.test(text))
        missing.add('@throws')
    },
    /**
     * Return the live missing set for documentation.
     * @param role - Captured role.
     * @returns Missing documentation elements.
     * @throws When the role is not documentation.
     */
    missing(role: SyntaxRole) {
      if (role !== 'documentation')
        throw Error(
          'The tree-sitter binding measures missing documentation only',
        )
      return missing
    },
  }
}
