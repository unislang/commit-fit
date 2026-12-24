/** @file Map language-neutral syntax roles to tree-sitter TypeScript and TSX node types. */

import type { Node } from 'web-tree-sitter'
import {
  syntaxRoles,
  type Settings,
  type SyntaxBinding,
  type SyntaxLayout,
  type SyntaxRole,
} from '@commit-fit/domain'
import type { SyntaxAdapter } from './structure.js'
import { parentOf, treeSitterContract } from './tree-sitter-contract.js'

type Mode = Settings['analysis']['complexity']['documentation']

/**
 * Node types of the tree-sitter TypeScript and TSX grammars for each role.
 * Overload, interface and abstract signatures have no body and are excluded,
 * as Babel excludes them.
 */
export const treeSitterBinding = {
  function: [
    'function_declaration',
    'function_expression',
    'generator_function_declaration',
    'generator_function',
    'arrow_function',
    'method_definition',
  ],
  parameter: ['required_parameter', 'optional_parameter'],
  loop: [
    'for_statement',
    'for_in_statement',
    'while_statement',
    'do_statement',
  ],
  conditional: ['if_statement'],
  switch: ['switch_statement'],
  case: ['switch_case', 'switch_default'],
  documentation: ['comment'],
} as const satisfies SyntaxBinding

/**
 * Where the grammars place child roles: parameters inside `formal_parameters`,
 * cases inside `switch_body`, and leading comments before their owner.
 */
export const treeSitterLayout = {
  parameter: { via: 'formal_parameters' },
  case: { via: 'switch_body' },
  documentation: { preceding: true },
} as const satisfies SyntaxLayout

const layout: SyntaxLayout = treeSitterLayout
const roles = new Map<string, SyntaxRole>(
  syntaxRoles.flatMap((role) =>
    treeSitterBinding[role].map((type) => [type, role] as const),
  ),
)

/**
 * Classify a tree-sitter node by its language-neutral role.
 * @param node - Named syntax node.
 * @returns The bound role, or undefined for nodes outside every pattern.
 */
export function roleOf(node: Node) {
  return roles.get(node.type)
}

/**
 * List the parameters a caller passes, excluding a TypeScript `this`
 * annotation. A bare arrow parameter, as in `x => x`, has no list.
 * @param fn - Function node.
 * @returns Runtime parameter nodes in declaration order.
 */
export function parametersOf(fn: Node) {
  const list = fn.childForFieldName('parameters')
  if (!list)
    return [fn.childForFieldName('parameter')].filter((p) => p !== null)
  return list.namedChildren.filter(
    (p) =>
      roleOf(p) === 'parameter' &&
      p.childForFieldName('pattern')?.type !== 'this',
  )
}

/**
 * Count the children of a node that the binding assigns to a role, looking
 * inside the wrapper node that the layout names for that role.
 * @param node - Parent syntax node, such as a switch statement.
 * @param role - Role of the children to count, such as case.
 * @returns Number of matching child nodes.
 */
export function childrenOf(node: Node, role: SyntaxRole) {
  if (role === 'parameter')
    return roleOf(node) === 'function' ? parametersOf(node).length : 0
  const placement = layout[role]
  const holders =
    placement !== undefined && 'via' in placement
      ? node.namedChildren.filter(({ type }) => type === placement.via)
      : [node]
  return holders
    .flatMap(({ namedChildren }) => namedChildren)
    .filter((child) => roleOf(child) === role).length
}

/**
 * Read a node's line span in the one-based numbering Babel reports.
 * @param node - Syntax node.
 * @returns Start and end lines.
 */
export function lines(node: Node) {
  return {
    start: { line: node.startPosition.row + 1 },
    end: { line: node.endPosition.row + 1 },
  }
}

/**
 * Name a function from its own identifier, its method key, a computed key
 * holding an identifier, or the variable it initializes.
 * @param fn - Function node.
 * @returns The function's label, or `(anonymous)`.
 */
export function functionLabel(fn: Node) {
  const name = fn.childForFieldName('name')
  const key =
    name?.type === 'computed_property_name' ? name.namedChildren[0] : name
  if (key?.type === 'identifier' || key?.type === 'property_identifier')
    return key.text
  const parent = parentOf(fn)
  const variable =
    parent?.type === 'variable_declarator'
      ? parent.childForFieldName('name')
      : null
  return variable?.type === 'identifier' ? variable.text : '(anonymous)'
}

/**
 * Adapt tree-sitter syntax trees for the language-neutral pattern evaluator.
 * Nodes know their parents, so contracts need no traversal context.
 * @param mode - Which function declarations require JSDoc.
 * @returns Role, child count, line span and contract readers for tree-sitter nodes.
 */
export function treeSitterAdapter(mode: Mode): SyntaxAdapter<Node, undefined> {
  return {
    roleOf,
    childrenOf,
    lines,
    /**
     * Read the contract of a function node.
     * @param node - Node that opens a function scope.
     * @returns The contract, or undefined for nodes that are not functions.
     */
    contract: (node) =>
      roleOf(node) === 'function'
        ? treeSitterContract(node, parametersOf(node), mode)
        : undefined,
  }
}
