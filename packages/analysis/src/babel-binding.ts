/** @file Map language-neutral syntax roles to Babel node types for JavaScript and TypeScript. */

import * as ast from '@babel/types'
import {
  syntaxRoles,
  type SyntaxBinding,
  type SyntaxRole,
} from '@commit-fit/domain'

/**
 * Babel node types for each role that Babel represents as a node. Parameters
 * and documentation are read from the function contract instead.
 */
export const babelBinding = {
  function: [
    'FunctionDeclaration',
    'FunctionExpression',
    'ObjectMethod',
    'ArrowFunctionExpression',
    'ClassMethod',
    'ClassPrivateMethod',
  ],
  loop: [
    'DoWhileStatement',
    'ForInStatement',
    'ForStatement',
    'WhileStatement',
    'ForOfStatement',
  ],
  conditional: ['IfStatement'],
  switch: ['SwitchStatement'],
  case: ['SwitchCase'],
} as const satisfies SyntaxBinding

const binding: SyntaxBinding = babelBinding
const roles = new Map<string, SyntaxRole>(
  syntaxRoles.flatMap((role) =>
    (binding[role] ?? []).map((type) => [type, role] as const),
  ),
)

/**
 * Classify a Babel node by its language-neutral role.
 * @param node - Parsed syntax node.
 * @returns The bound role, or undefined for nodes outside every pattern.
 */
export function roleOf(node: ast.Node) {
  return roles.get(node.type)
}

/**
 * Count the direct children of a node that the binding assigns to a role.
 * @param node - Parent syntax node, such as a switch statement.
 * @param role - Role of the children to count, such as case.
 * @returns Number of matching child nodes across the node's own fields.
 */
export function childrenOf(node: ast.Node, role: SyntaxRole) {
  const values: readonly unknown[] = Object.values(node)
  return values
    .flatMap((value): readonly unknown[] =>
      Array.isArray(value) ? value : [value],
    )
    .filter((child) => ast.isNode(child) && roleOf(child) === role).length
}

/**
 * Narrow a node to a Babel function so its contract can be read.
 * @param node - Parsed syntax node.
 * @returns The same node as a function, or undefined for other nodes.
 */
export function functionOf(node: ast.Node) {
  return ast.isFunction(node) ? node : undefined
}
