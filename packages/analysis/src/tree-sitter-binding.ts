/** @file Describe the tree-sitter TypeScript and TSX grammars: roles, parameters, names, decisions and contracts. */

import type { Node } from 'web-tree-sitter'
import type { SyntaxBinding, SyntaxLayout } from '@commit-fit/domain'
import { grammarReader, type GrammarLanguage } from './tree-sitter-adapter.js'
import { parentOf, treeSitterContract } from './tree-sitter-contract.js'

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
  branch: ['if_statement'],
  switch: ['switch_statement'],
  case: ['switch_case', 'switch_default'],
  documentation: ['comment'],
} as const satisfies SyntaxBinding

/**
 * Where the grammars place child roles: parameters inside `formal_parameters`,
 * `else if` branches inside `else_clause`, cases inside `switch_body`, and
 * leading comments before their owner.
 */
export const treeSitterLayout = {
  parameter: { via: 'formal_parameters' },
  branch: { via: 'else_clause' },
  case: { via: 'switch_body' },
  documentation: { preceding: true },
} as const satisfies SyntaxLayout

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
      (p.type === 'required_parameter' || p.type === 'optional_parameter') &&
      p.childForFieldName('pattern')?.type !== 'this',
  )
}

/**
 * Tell the `if` of an `else if`, which continues the chain of the `if` that
 * owns the `else`. An `if` inside an `else { … }` block is nested instead.
 * @param node - Conditional node.
 * @returns True when the node sits directly in another `if`'s else clause.
 */
export function continuesChain(node: Node) {
  const clause = parentOf(node)
  return (
    clause?.type === 'else_clause' && parentOf(clause)?.type === 'if_statement'
  )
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
 * The TypeScript grammar. Decisions mirror the Babel scorer: branches, loops,
 * catches, non-default cases, short-circuit operators and assignments, default
 * values and optional chains.
 */
export const typescriptLanguage: GrammarLanguage = {
  grammar: {
    package: 'tree-sitter-typescript',
    file: 'tree-sitter-typescript.wasm',
  },
  binding: treeSitterBinding,
  layout: treeSitterLayout,
  parameters: parametersOf,
  label: functionLabel,
  contract: treeSitterContract,
  continues: continuesChain,
  decisions: [
    'if_statement',
    'ternary_expression',
    'for_statement',
    'for_in_statement',
    'while_statement',
    'do_statement',
    'catch_clause',
    'switch_case',
    'required_parameter',
    'optional_parameter',
    'assignment_pattern',
    'object_assignment_pattern',
    'optional_chain',
    'call_expression',
  ],
  operators: ['&&', '||', '??', '&&=', '||=', '??='],
  /**
   * Count a parameter only with a default value, and a call only when it is
   * optional, as in `run?.()`, whose `?.` token has no node of its own.
   * @param node - Decision node.
   * @returns False for a plain parameter or call.
   */
  decides(node) {
    if (node.type === 'call_expression')
      return node.children.some((child) => child.type === '?.')
    return (
      !node.type.endsWith('_parameter') ||
      node.childForFieldName('value') !== null
    )
  },
}

/** The TSX grammar, which also reads JavaScript and JSX. */
export const tsxLanguage: GrammarLanguage = {
  ...typescriptLanguage,
  grammar: { package: 'tree-sitter-typescript', file: 'tree-sitter-tsx.wasm' },
}

const typescript = grammarReader(typescriptLanguage)

/** Classify a TypeScript node by its role. */
export const { roleOf, childrenOf } = typescript

/** Adapt TypeScript trees for the pattern evaluator. */
export const treeSitterAdapter = typescript.adapter
