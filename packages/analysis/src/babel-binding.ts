/** @file Map language-neutral syntax roles to Babel node types for JavaScript and TypeScript. */

import * as ast from '@babel/types'
import {
  syntaxRoles,
  type Settings,
  type SyntaxBinding,
  type SyntaxRole,
} from '@commit-fit/domain'
import {
  functionContract,
  runtimeParameters,
  type Parents,
} from './function-contract.js'
import type { FunctionContract, SyntaxAdapter } from './structure.js'

type Mode = Settings['analysis']['complexity']['documentation']

/**
 * Babel node types for each role that Babel represents as a node. The adapter
 * reads parameters from function nodes and documentation from JSDoc.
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
 * Classify a Babel node by its language-neutral role. An `if` in the `else`
 * position of another `if` continues that chain as a branch.
 * @param node - Parsed syntax node.
 * @param parents - Enclosing nodes, nearest last.
 * @returns The bound role, or undefined for nodes outside every pattern.
 */
export function roleOf(node: ast.Node, parents: Parents = []) {
  const parent = parents.at(-1)?.node
  if (ast.isIfStatement(parent) && parent.alternate === node) return 'branch'
  return roles.get(node.type)
}

/**
 * Count the `else if` branches that continue a conditional chain.
 * @param node - First conditional of the chain.
 * @returns Number of branches after the first condition.
 */
function branchesOf(node: ast.Node) {
  let count = 0
  for (
    let next = ast.isIfStatement(node) ? node.alternate : null;
    ast.isIfStatement(next);
    next = next.alternate
  )
    count++
  return count
}

/**
 * Count the direct children of a node that the binding assigns to a role.
 * Parameters are counted from a function's runtime parameter list, and
 * branches along the whole `else if` chain.
 * @param node - Parent syntax node, such as a switch statement.
 * @param role - Role of the children to count, such as case.
 * @returns Number of matching child nodes across the node's own fields.
 */
export function childrenOf(node: ast.Node, role: SyntaxRole) {
  if (role === 'parameter') {
    const fn = functionOf(node)
    return fn ? runtimeParameters(fn).length : 0
  }
  if (role === 'branch') return branchesOf(node)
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

/**
 * Name a function from its own identifier, its method key or the variable it
 * initializes.
 * @param fn - Function node.
 * @param parent - Direct parent node, if any.
 * @returns The function's label, or `(anonymous)`.
 */
export function functionLabel(fn: ast.Function, parent?: ast.Node) {
  if ('id' in fn && fn.id) return fn.id.name
  if ('key' in fn && ast.isIdentifier(fn.key)) return fn.key.name
  if (ast.isVariableDeclarator(parent) && ast.isIdentifier(parent.id))
    return parent.id.name
  return '(anonymous)'
}

/**
 * Read a function's JSDoc contract as the evaluator expects it.
 * @param fn - Function node.
 * @param parents - Ancestors used to find JSDoc on the surrounding declaration.
 * @param mode - Which function declarations require JSDoc.
 * @returns Observer for nested nodes and missing documentation elements.
 */
function babelContract(
  fn: ast.Function,
  parents: Parents,
  mode: Mode,
): FunctionContract<ast.Node> {
  const contract = functionContract(fn, parents, mode)
  return {
    observe: contract.observe,
    /**
     * Return the live missing set for documentation.
     * @param role - Captured role.
     * @returns Missing documentation elements.
     * @throws When the role is not documentation.
     */
    missing(role) {
      if (role !== 'documentation')
        throw Error('The Babel binding measures missing documentation only')
      return contract.missing
    },
  }
}

/**
 * Adapt Babel syntax trees for the language-neutral pattern evaluator.
 * @param mode - Which function declarations require JSDoc.
 * @returns Role, child count, line span and contract readers for Babel nodes.
 */
export function babelAdapter(mode: Mode): SyntaxAdapter<ast.Node, Parents> {
  return {
    roleOf,
    childrenOf,
    /**
     * Read Babel's source location for a node.
     * @param node - Parsed syntax node.
     * @returns Start and end lines, or nothing when the parser omitted them.
     */
    lines: (node) => node.loc,
    /**
     * Read the contract of a function node.
     * @param node - Node that opens a function scope.
     * @param parents - Ancestors supplied by traversal.
     * @returns The contract, or undefined for nodes that are not functions.
     */
    contract(node, parents) {
      const fn = functionOf(node)
      return fn && babelContract(fn, parents, mode)
    },
  }
}
