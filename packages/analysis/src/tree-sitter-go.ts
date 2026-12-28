/** @file Describe the tree-sitter Go grammar: roles, parameters, names and decisions. */

import type { Node } from 'web-tree-sitter'
import type { GrammarLanguage } from './tree-sitter-adapter.js'

/** Declarations in a parameter list. Each may name several parameters. */
const declarations = new Set([
  'parameter_declaration',
  'variadic_parameter_declaration',
])

/** Statements that bind a function literal to names on their left side. */
const binders: Readonly<Record<string, string>> = {
  short_var_declaration: 'left',
  assignment_statement: 'left',
  var_spec: 'name',
}

/**
 * List the parameters a caller passes. `a, b int` declares two, an unnamed
 * `int` declares one, and the method receiver and results are not
 * parameters.
 * @param fn - Function, method or function literal.
 * @returns One node per parameter in declaration order.
 */
export function goParameters(fn: Node) {
  return fn
    .childrenForFieldName('parameters')
    .flatMap(({ namedChildren }) => namedChildren)
    .filter(({ type }) => declarations.has(type))
    .flatMap((declaration) => {
      const names = declaration.childrenForFieldName('name')
      return names.length ? names : [declaration]
    })
}

/**
 * Find the name a function literal is assigned to, as in `run := func() {}`
 * or `var run = func() {}`, by its position in the value list.
 * @param fn - Function literal.
 * @returns The bound name, or undefined when the literal is not assigned.
 */
function boundName(fn: Node) {
  const values = fn.parent
  const statement = values?.parent
  const side = statement && binders[statement.type]
  if (values?.type !== 'expression_list' || !side) return undefined
  const names = statement.childrenForFieldName(side)
  const targets =
    names[0]?.type === 'expression_list' ? names[0].namedChildren : names
  const index = values.namedChildren.findIndex((value) => value.id === fn.id)
  const target = targets[index]
  return target?.type === 'identifier' ? target.text : undefined
}

/**
 * Name a function from its declaration, or a function literal from the
 * variable it initializes.
 * @param fn - Function, method or function literal.
 * @returns The function's name, or `(anonymous)`.
 */
export function goLabel(fn: Node) {
  return fn.childForFieldName('name')?.text ?? boundName(fn) ?? '(anonymous)'
}

/**
 * Tell the `if` of an `else if`, which Go places directly in the `else` of
 * the `if` before it. An `if` inside an `else { … }` block is nested instead.
 * @param node - Conditional node.
 * @returns True when the node is another `if`'s alternative.
 */
export function continuesGoChain(node: Node) {
  const parent = node.parent
  return (
    parent?.type === 'if_statement' &&
    parent.childForFieldName('alternative')?.id === node.id
  )
}

/**
 * The Go grammar. Go has one loop keyword, `for`, and no conditional
 * expression or exceptions. Decisions are branches, loops, non-default
 * cases of expression, type and `select` switches, and `&&` or `||`. A
 * `select` waits on channels rather than dispatching on a value, so it is not
 * a switch. Doc comments are plain comments, so missing documentation is not
 * measured yet.
 */
export const goLanguage: GrammarLanguage = {
  grammar: { package: 'tree-sitter-go', file: 'tree-sitter-go.wasm' },
  binding: {
    function: ['function_declaration', 'method_declaration', 'func_literal'],
    parameter: [...declarations],
    loop: ['for_statement'],
    conditional: ['if_statement'],
    branch: ['if_statement'],
    switch: ['expression_switch_statement', 'type_switch_statement'],
    case: ['expression_case', 'type_case', 'default_case'],
  },
  layout: { parameter: { via: 'parameter_list' } },
  parameters: goParameters,
  label: goLabel,
  continues: continuesGoChain,
  decisions: [
    'if_statement',
    'for_statement',
    'expression_case',
    'type_case',
    'communication_case',
  ],
  operators: ['&&', '||'],
}
