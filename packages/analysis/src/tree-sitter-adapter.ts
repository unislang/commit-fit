/** @file Adapt any tree-sitter grammar to the pattern evaluator and the complexity scorer from a language description. */

import type { Node } from 'web-tree-sitter'
import {
  syntaxRoles,
  type Settings,
  type SyntaxBinding,
  type SyntaxLayout,
  type SyntaxRole,
} from '@commit-fit/domain'
import type { FunctionContract, SyntaxAdapter } from './structure.js'

type Mode = Settings['analysis']['complexity']['documentation']

/** Everything the evaluator and scorer need to know about one grammar. */
export type GrammarLanguage = {
  /** Package and file name of the WebAssembly grammar. */
  grammar: { package: string; file: string }
  /** Node types for each role. Parameter types only feed printed queries. */
  binding: SyntaxBinding
  /** Wrappers and leading siblings that hold child roles. */
  layout: SyntaxLayout
  /** Parameters a caller passes, without an implicit receiver. */
  parameters: (fn: Node) => readonly Node[]
  /** Name of a function, or `(anonymous)`. */
  label: (fn: Node) => string
  /** Documentation contract, for grammars that measure it. */
  contract?: (
    fn: Node,
    parameters: readonly Node[],
    mode: Mode,
  ) => FunctionContract<Node> | undefined
  /** Node types that each add one path, such as `if_statement`. */
  decisions: readonly string[]
  /** Operator tokens that add one path, such as `&&` or `and`. */
  operators: readonly string[]
  /** Exclude a decision node that adds no path, such as a default case. */
  decides?: (node: Node) => boolean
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
 * Build the test for nodes that add one path through their function.
 * @param language - Grammar description.
 * @returns A check that is true for a decision node or a decision operator.
 */
function decisionTest(language: GrammarLanguage) {
  const decisions = new Set(language.decisions)
  const operators = new Set(language.operators)
  return (node: Node) => {
    if (decisions.has(node.type)) return language.decides?.(node) ?? true
    const operator = node.childForFieldName('operator')?.type
    return operator !== undefined && operators.has(operator)
  }
}

/**
 * Build the role, child count, decision and adapter readers for one grammar.
 * Parameters never anchor a pattern, so `roleOf` leaves them unclassified:
 * some grammars, such as Python, use plain identifiers for them.
 * @param language - Grammar description.
 * @returns Readers shared by pattern evaluation and complexity scoring.
 */
export function grammarReader(language: GrammarLanguage) {
  const { binding, layout } = language
  const roles = new Map<string, SyntaxRole>(
    syntaxRoles
      .filter((role) => role !== 'parameter')
      .flatMap((role) => (binding[role] ?? []).map((type) => [type, role])),
  )
  /**
   * Classify a node by its language-neutral role.
   * @param node - Named syntax node.
   * @returns The bound role, or undefined for nodes outside every pattern.
   */
  const roleOf = (node: Node) => roles.get(node.type)
  /**
   * Count the children of a node that hold a role, looking inside the
   * wrapper that the layout names for that role.
   * @param node - Parent syntax node, such as a switch statement.
   * @param role - Role of the children to count, such as case.
   * @returns Number of matching child nodes.
   */
  function childrenOf(node: Node, role: SyntaxRole) {
    if (role === 'parameter')
      return roleOf(node) === 'function' ? language.parameters(node).length : 0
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
   * Adapt the grammar for the pattern evaluator. Nodes know their parents,
   * so contracts need no traversal context.
   * @param mode - Which functions require documentation.
   * @returns Role, child count, line span and contract readers.
   */
  function adapter(mode: Mode): SyntaxAdapter<Node, undefined> {
    return {
      roleOf,
      childrenOf,
      lines,
      /**
       * Read the contract of a function node.
       * @param node - Node that opens a function scope.
       * @returns The contract, or undefined without one.
       */
      contract: (node) =>
        roleOf(node) === 'function'
          ? language.contract?.(node, language.parameters(node), mode)
          : undefined,
    }
  }
  return { roleOf, childrenOf, decides: decisionTest(language), adapter }
}
