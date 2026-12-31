/** @file Describe the tree-sitter TypeScript and TSX grammars: roles, parameters, names, decisions and contracts. */

import type { Node } from 'web-tree-sitter'
import type { SyntaxBinding, SyntaxLayout } from '@commit-fit/domain'
import { grammarReader, type GrammarLanguage } from './tree-sitter-adapter.js'
import {
  parentOf,
  parentType,
  treeSitterContract,
} from './tree-sitter-contract.js'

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

const parameterTypes = new Set(['required_parameter', 'optional_parameter'])
const keyTypes = new Set(['identifier', 'property_identifier'])
const variableTypes = new Set(['identifier'])

/**
 * Report whether a parameter is a TypeScript `this` annotation.
 * @param parameter - Parameter node.
 * @returns True when the parameter's pattern is `this`.
 */
function isThis(parameter: Node) {
  return parameter.childForFieldName('pattern')?.type === 'this'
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
    (p) => parameterTypes.has(p.type) && !isThis(p),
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
  return clause?.type === 'else_clause' && parentType(clause) === 'if_statement'
}

/**
 * Read a function's own name, unwrapping a computed key such as `[name]`.
 * @param fn - Function node.
 * @returns The name node, the first node of a computed key, or nothing.
 */
function keyOf(fn: Node) {
  const name = fn.childForFieldName('name')
  return name?.type === 'computed_property_name' ? name.namedChildren[0] : name
}

/**
 * Read the name of the variable that a function initializes.
 * @param fn - Function node.
 * @returns The declarator's name node, or null for other functions.
 */
function variableOf(fn: Node) {
  const parent = parentOf(fn)
  return parent?.type === 'variable_declarator'
    ? parent.childForFieldName('name')
    : null
}

/**
 * Read the text of a node of one of the accepted types.
 * @param node - Candidate name node, when there is one.
 * @param accepted - Node types that hold a plain name.
 * @returns The node's text, or undefined for a missing or other node.
 */
function textOf(node: Node | null | undefined, accepted: ReadonlySet<string>) {
  return node && accepted.has(node.type) ? node.text : undefined
}

/**
 * Name a function from its own identifier, its method key, a computed key
 * holding an identifier, or the variable it initializes.
 * @param fn - Function node.
 * @returns The function's label, or `(anonymous)`.
 */
export function functionLabel(fn: Node) {
  return (
    textOf(keyOf(fn), keyTypes) ??
    textOf(variableOf(fn), variableTypes) ??
    '(anonymous)'
  )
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
