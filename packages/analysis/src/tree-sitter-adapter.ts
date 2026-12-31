/** @file Adapt any tree-sitter grammar to the pattern evaluator and the complexity scorer from a language description. */

import type { Node } from 'web-tree-sitter'
import {
  syntaxRoles,
  type DocumentationMode,
  type SyntaxBinding,
  type SyntaxLayout,
  type SyntaxRole,
} from '@commit-fit/domain'
import type { FunctionContract, SyntaxAdapter } from './structure.js'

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
    mode: DocumentationMode,
  ) => FunctionContract<Node> | undefined
  /** Node types that each add one path, such as `if_statement`. */
  decisions: readonly string[]
  /** Operator tokens that add one path, such as `&&` or `and`. */
  operators: readonly string[]
  /** Exclude a decision node that adds no path, such as a default case. */
  decides?: (node: Node) => boolean
  /**
   * Tell a conditional that continues the chain of the conditional before
   * it, such as the `if` of a TypeScript `else if`. Grammars with their own
   * branch node, such as Python `elif_clause`, bind it to `branch` instead.
   */
  continues?: (node: Node) => boolean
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
 * Accept every node, for grammars whose decision nodes always add a path.
 * @returns True.
 */
function always() {
  return true
}

/**
 * Reject every node, for grammars whose conditionals never continue a chain.
 * @returns False.
 */
function never() {
  return false
}

/**
 * Report whether a node applies one of the operators that add a path.
 * @param node - Syntax node.
 * @param operators - Operator tokens that add one path.
 * @returns True when the node has an operator field holding such a token.
 */
function hasOperator(node: Node, operators: ReadonlySet<string>) {
  const operator = node.childForFieldName('operator')
  return operator !== null && operators.has(operator.type)
}

/**
 * Build the test for nodes that add one path through their function.
 * @param language - Grammar description.
 * @returns A check that is true for a decision node or a decision operator.
 */
function decisionTest(language: GrammarLanguage) {
  const decisions = new Set(language.decisions)
  const operators = new Set(language.operators)
  const decides = language.decides ?? always
  return (node: Node) =>
    decisions.has(node.type) ? decides(node) : hasOperator(node, operators)
}

/**
 * List the nodes whose children hold a role: the wrappers that the layout
 * names for the role, or the node itself.
 * @param node - Parent syntax node.
 * @param layout - Child placement for roles that are not nested directly.
 * @param role - Role of the children to look for.
 * @returns Nodes to read children from.
 */
function holdersOf(node: Node, layout: SyntaxLayout, role: SyntaxRole) {
  const placement = layout[role]
  return placement !== undefined && 'via' in placement
    ? node.namedChildren.filter(({ type }) => type === placement.via)
    : [node]
}

/**
 * Build the classifier that gives a node its language-neutral role.
 * Parameters never anchor a pattern, so it leaves them unclassified: some
 * grammars, such as Python, use plain identifiers for them. A node type
 * bound to several roles takes the first, such as an `if_statement` that is
 * a conditional unless it continues a chain.
 * @param language - Grammar description.
 * @returns The classifier.
 */
function roleReader(language: GrammarLanguage) {
  const roles = new Map<string, SyntaxRole>(
    syntaxRoles
      .filter((role) => role !== 'parameter')
      .flatMap((role) =>
        (language.binding[role] ?? []).map((type): [string, SyntaxRole] => [
          type,
          role,
        ]),
      )
      .reverse(),
  )
  const continues = language.continues ?? never
  /**
   * Classify a node by its language-neutral role.
   * @param node - Named syntax node.
   * @returns The bound role, or undefined for nodes outside every pattern.
   */
  return (node: Node) => {
    const role = roles.get(node.type)
    return role === 'conditional' && continues(node) ? 'branch' : role
  }
}

/**
 * Build the role, child count, decision and adapter readers for one grammar.
 * @param language - Grammar description.
 * @returns Readers shared by pattern evaluation and complexity scoring.
 */
export function grammarReader(language: GrammarLanguage) {
  const roleOf = roleReader(language)
  /**
   * Count the parameters a caller passes to a function node.
   * @param node - Syntax node.
   * @returns Number of parameters, or zero for a node that is not a function.
   */
  function parameterCount(node: Node) {
    return roleOf(node) === 'function' ? language.parameters(node).length : 0
  }
  /**
   * Count the children of a node that hold a role, looking inside the
   * wrapper that the layout names for that role. A branch also counts the
   * branches that continue it, so a chain counts as a whole.
   * @param node - Parent syntax node, such as a switch statement.
   * @param role - Role of the children to count, such as case.
   * @returns Number of matching child nodes.
   */
  function childrenOf(node: Node, role: SyntaxRole): number {
    if (role === 'parameter') return parameterCount(node)
    const found = holdersOf(node, language.layout, role)
      .flatMap(({ namedChildren }) => namedChildren)
      .filter((child) => roleOf(child) === role)
    return role === 'branch'
      ? found.reduce((sum, child) => sum + 1 + childrenOf(child, role), 0)
      : found.length
  }
  /**
   * Adapt the grammar for the pattern evaluator. Nodes know their parents,
   * so contracts need no traversal context.
   * @param mode - Which functions require documentation.
   * @returns Role, child count, line span and contract readers.
   */
  function adapter(mode: DocumentationMode): SyntaxAdapter<Node, undefined> {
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
