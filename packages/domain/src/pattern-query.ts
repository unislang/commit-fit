/** @file Print a pattern query in tree-sitter query syntax for a parser binding. */

import type {
  NodeQuery,
  SyntaxBinding,
  SyntaxLayout,
  SyntaxRole,
} from './pattern-schema.js'

/**
 * Read the node types a binding gives a role.
 * @param role - Role to look up.
 * @param binding - Node type names for each role.
 * @returns At least one node type name.
 * @throws When the binding has no node type for the role.
 */
function boundTypes(role: SyntaxRole, binding: SyntaxBinding) {
  const types = binding[role] ?? []
  if (types.length === 0)
    throw Error('The binding has no node type for the ' + role + ' role')
  return types
}

/**
 * Render one role as a node, or as an alternation when the binding gives the
 * role several node types, repeating the inner children in each alternative.
 * @param role - Role to render.
 * @param inner - Already rendered children, each with a leading space.
 * @param binding - Node type names for each role.
 * @returns Node or alternation text without quantifier or capture.
 */
function alternatives(role: SyntaxRole, inner: string, binding: SyntaxBinding) {
  const nodes = boundTypes(role, binding).map(
    (type) => '(' + type + inner + ')',
  )
  return nodes.length === 1 ? nodes.join('') : '[' + nodes.join(' ') + ']'
}

/**
 * Report whether the layout places a role before its owner.
 * @param layout - Child placement for roles that are not nested directly.
 * @param role - Child role.
 * @returns True when the role is a preceding sibling, such as a comment.
 */
function precedes(layout: SyntaxLayout, role: SyntaxRole) {
  const placement = layout[role]
  return placement !== undefined && 'preceding' in placement
}

/**
 * Read the wrapper node a layout puts around a role.
 * @param layout - Child placement for roles that are not nested directly.
 * @param role - Child role.
 * @returns Wrapper node type, or undefined for a directly nested role.
 */
function wrapper(layout: SyntaxLayout, role: SyntaxRole) {
  const placement = layout[role]
  return placement !== undefined && 'via' in placement
    ? placement.via
    : undefined
}

/**
 * Carry a child's optionality over to its wrapper.
 * @param child - Child query.
 * @returns An optional quantifier when the child may be absent, else nothing.
 */
function wrapperQuantifier(child: NodeQuery) {
  return ['?', '*'].includes(child.quantifier ?? '') ? '?' : ''
}

/**
 * Render a nested child, inside its wrapper node when the layout names one.
 * A wrapper is optional when the child is.
 * @param child - Child query.
 * @param binding - Node type names for each role.
 * @param layout - Child placement for roles that are not nested directly.
 * @returns Child text with its quantifier and capture.
 */
function nested(
  child: NodeQuery,
  binding: SyntaxBinding,
  layout: SyntaxLayout,
) {
  const text = printQuery(child, binding, layout)
  const via = wrapper(layout, child.role)
  if (via === undefined) return text
  return '(' + via + ' ' + text + ')' + wrapperQuantifier(child)
}

/**
 * Render the quantifier and capture that follow a node.
 * @param query - Root or child node query.
 * @returns Suffix text, empty when the node has neither.
 */
function suffix(query: NodeQuery) {
  const capture = query.capture === undefined ? '' : ' @' + query.capture
  return (query.quantifier ?? '') + capture
}

/**
 * Wrap a node with the siblings that must come immediately before it.
 * @param before - Rendered preceding siblings, each ending in an anchor.
 * @param node - Rendered node.
 * @returns The node alone, or a group that anchors the siblings to it.
 */
function anchored(before: readonly string[], node: string) {
  return before.length === 0 ? node : '(' + before.join('') + node + ')'
}

/**
 * Render a node query with the binding's node type names. A role bound to
 * several node types becomes an alternation, for example
 * `[(for_statement) (while_statement)] @loop`. The layout moves a child into a
 * wrapper node, or before its owner as an anchored sibling, to follow a real
 * grammar such as `((comment)? @documentation . (function_declaration) @function)`.
 * @param query - Root or child node query.
 * @param binding - Node type names for each role.
 * @param layout - Child placement for roles that are not nested directly.
 * @returns Query text with quantifiers and captures.
 */
export function printQuery(
  query: NodeQuery,
  binding: SyntaxBinding,
  layout: SyntaxLayout = {},
): string {
  const children = query.children ?? []
  const inner = children
    .filter(({ role }) => !precedes(layout, role))
    .map((child) => ' ' + nested(child, binding, layout))
    .join('')
  const node = alternatives(query.role, inner, binding) + suffix(query)
  const before = children
    .filter(({ role }) => precedes(layout, role))
    .map((child) => printQuery(child, binding, layout) + ' . ')
  return anchored(before, node)
}
