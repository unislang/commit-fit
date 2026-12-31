/** @file Describe the tree-sitter Python grammar: roles, parameters, names and decisions. */

import type { Node } from 'web-tree-sitter'
import type { GrammarLanguage } from './tree-sitter-adapter.js'

/** Node types of declared parameters. Separators and comments are not parameters. */
const parameterTypes = [
  'identifier',
  'default_parameter',
  'typed_parameter',
  'typed_default_parameter',
  'list_splat_pattern',
  'dictionary_splat_pattern',
]
const parameters = new Set(parameterTypes)

/**
 * Find the definition a function belongs to, through any decorators.
 * @param fn - Function definition.
 * @returns The decorated definition, or the function itself.
 */
function definitionOf(fn: Node) {
  return fn.parent?.type === 'decorated_definition' ? fn.parent : fn
}

/**
 * Report whether a definition sits directly in a class body.
 * @param definition - Function definition with its decorators.
 * @returns True for a method.
 */
function inClass(definition: Node) {
  return definition.parent?.parent?.type === 'class_definition'
}

/**
 * Report whether a definition is marked `@staticmethod`.
 * @param definition - Function definition with its decorators.
 * @returns True for a static method.
 */
function isStatic(definition: Node) {
  return definition.namedChildren.some(
    (child) => child.type === 'decorator' && child.text === '@staticmethod',
  )
}

/**
 * Report whether a function receives its instance or class as the first
 * argument: a method defined in a class body and not marked `@staticmethod`.
 * @param fn - Function definition.
 * @returns True when the first parameter is an implicit receiver.
 */
export function hasReceiver(fn: Node) {
  const definition = definitionOf(fn)
  return inClass(definition) && !isStatic(definition)
}

/**
 * List the parameters a caller passes, without `/` and `*` separators,
 * comments, or the `self` or `cls` receiver of a method.
 * @param fn - Function definition.
 * @returns Parameter nodes in declaration order.
 */
export function pythonParameters(fn: Node) {
  // Every definition has exactly one parameter list.
  const declared = fn.namedChildren
    .filter(({ type }) => type === 'parameters')
    .flatMap(({ namedChildren }) => namedChildren)
    .filter((p) => parameters.has(p.type))
  return hasReceiver(fn) ? declared.slice(1) : declared
}

/**
 * Name a function from its definition.
 * @param fn - Function definition.
 * @returns The function's name.
 */
export function pythonLabel(fn: Node) {
  // The name is the definition's only direct identifier child.
  return fn.namedChildren
    .filter(({ type }) => type === 'identifier')
    .map(({ text }) => text)
    .join('')
}

/**
 * Report whether a match case is the wildcard `case _:`, which, like a
 * `default` label, adds no path.
 * @param node - Case clause.
 * @returns True for an unguarded wildcard case.
 */
function isWildcard(node: Node) {
  const patterns = node.namedChildren
    .filter((c) => c.type === 'case_pattern')
    .map((c) => c.text)
  return (
    patterns.length === 1 &&
    patterns[0] === '_' &&
    node.childForFieldName('guard') === null
  )
}

/**
 * The Python grammar. A lambda is one expression, so it counts toward its
 * enclosing function. A docstring sits inside the function body, so missing
 * documentation is not measured yet. Decisions are branches, `elif`, loops,
 * `except`, conditional expressions, comprehension clauses, non-wildcard
 * match cases and `and` or `or`.
 */
export const pythonLanguage: GrammarLanguage = {
  grammar: { package: 'tree-sitter-python', file: 'tree-sitter-python.wasm' },
  binding: {
    function: ['function_definition'],
    parameter: parameterTypes,
    loop: ['for_statement', 'while_statement'],
    conditional: ['if_statement'],
    branch: ['elif_clause'],
    switch: ['match_statement'],
    case: ['case_clause'],
  },
  layout: { parameter: { via: 'parameters' }, case: { via: 'block' } },
  parameters: pythonParameters,
  label: pythonLabel,
  decisions: [
    'if_statement',
    'elif_clause',
    'for_statement',
    'while_statement',
    'except_clause',
    'conditional_expression',
    'for_in_clause',
    'if_clause',
    'case_clause',
  ],
  operators: ['and', 'or'],
  /**
   * Skip the wildcard case.
   * @param node - Decision node.
   * @returns False for `case _:`.
   */
  decides: (node) => node.type !== 'case_clause' || !isWildcard(node),
}
