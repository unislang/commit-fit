/** @file Print a pattern query in tree-sitter query syntax for a parser binding. */

import type { NodeQuery, SyntaxBinding } from './pattern-schema.js'

/**
 * Render a node query with the binding's node type names. A role bound to
 * several node types becomes an alternation, for example
 * `[(for_statement) (while_statement)] @loop`.
 * @param query - Root or child node query.
 * @param binding - Node type names for each role.
 * @returns Query text with quantifiers and captures.
 * @throws When the binding has no node type for a role in the query.
 */
export function printQuery(query: NodeQuery, binding: SyntaxBinding): string {
  const [first, ...others] = binding[query.role] ?? []
  if (first === undefined)
    throw Error('The binding has no node type for the ' + query.role + ' role')
  const inner = (query.children ?? [])
    .map((child) => ' ' + printQuery(child, binding))
    .join('')
  const node =
    others.length === 0
      ? '(' + first + inner + ')'
      : '[' +
        [first, ...others].map((type) => '(' + type + inner + ')').join(' ') +
        ']'
  const capture = query.capture === undefined ? '' : ' @' + query.capture
  return node + (query.quantifier ?? '') + capture
}
