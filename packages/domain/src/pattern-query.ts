/** @file Print a pattern query in tree-sitter query syntax for a parser binding. */

import type {
  NodeQuery,
  SyntaxBinding,
  SyntaxLayout,
  SyntaxRole,
} from './pattern-schema.js'

/**
 * Render one role as a node, or as an alternation when the binding gives the
 * role several node types, repeating the inner children in each alternative.
 * @param role - Role to render.
 * @param inner - Already rendered children, each with a leading space.
 * @param binding - Node type names for each role.
 * @returns Node or alternation text without quantifier or capture.
 * @throws When the binding has no node type for the role.
 */
function alternatives(role: SyntaxRole, inner: string, binding: SyntaxBinding) {
  const types = binding[role] ?? []
  if (types.length === 0)
    throw Error('The binding has no node type for the ' + role + ' role')
  const nodes = types.map((type) => '(' + type + inner + ')')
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
  const placement = layout[child.role]
  if (placement === undefined || !('via' in placement)) return text
  const optional = child.quantifier === '?' || child.quantifier === '*'
  return '(' + placement.via + ' ' + text + ')' + (optional ? '?' : '')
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
 * @throws When the binding has no node type for a role in the query.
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
  const capture = query.capture === undefined ? '' : ' @' + query.capture
  const node =
    alternatives(query.role, inner, binding) +
    (query.quantifier ?? '') +
    capture
  const before = children
    .filter(({ role }) => precedes(layout, role))
    .map((child) => printQuery(child, binding, layout) + ' . ')
  return before.length === 0 ? node : '(' + before.join('') + node + ')'
}
