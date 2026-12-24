/** @file Measure structural patterns with tree-sitter's WebAssembly parser, kept apart from the package index so the CLI bundle does not load WebAssembly. */

import { createRequire } from 'node:module'
import { Language, Parser, Query, type Node } from 'web-tree-sitter'
import {
  patternEntries,
  printQuery,
  type NodeQuery,
  type Settings,
} from '@commit-fit/domain'
import { structure, type Catalog } from './structure.js'
import {
  functionLabel,
  roleOf,
  treeSitterAdapter,
  treeSitterBinding,
  treeSitterLayout,
} from './tree-sitter-binding.js'
import { functionNames } from './function-names.js'

type Policy = Settings['analysis']['complexity']
type Syntax = Policy['languages'][number]['syntax']
type Visitor = { enter(node: Node): void; exit(node: Node): void }

export {
  treeSitterAdapter,
  treeSitterBinding,
  treeSitterLayout,
} from './tree-sitter-binding.js'

/**
 * Visit every named node in document order, entering parents before children
 * and leaving them after. Anonymous nodes are punctuation and keywords.
 * @param node - Root of the subtree to visit.
 * @param visitor - Entry and exit callbacks.
 */
export function walk(node: Node, visitor: Visitor) {
  visitor.enter(node)
  for (const child of node.namedChildren) walk(child, visitor)
  visitor.exit(node)
}

/**
 * Evaluate a pattern catalog over one parsed tree, naming functions as the
 * Babel walk does.
 * @param root - Program node.
 * @param mode - Which function declarations require JSDoc.
 * @param catalog - Ordered patterns to evaluate.
 * @returns Measurements keyed like the Babel evaluation.
 */
export function measureTree<Id extends string>(
  root: Node,
  mode: Policy['documentation'],
  catalog: Catalog<Id>,
) {
  const shape = structure(treeSitterAdapter(mode), catalog)
  const names = functionNames()
  walk(root, {
    /**
     * Enter a node, opening a named scope for functions.
     * @param node - Node being entered.
     */
    enter(node) {
      if (roleOf(node) === 'function') names.enter(functionLabel(node))
      shape.enter(node, names.current(), undefined)
    },
    /**
     * Leave a node, closing the scope of a function.
     * @param node - Node being left.
     */
    exit(node) {
      shape.exit(node)
      if (roleOf(node) === 'function') names.leave()
    },
  })
  return shape.measurements
}

/**
 * Load the WebAssembly runtime and both TypeScript grammars once. JavaScript
 * and JSX use the TSX grammar, which accepts both.
 * @returns A parser-backed measure function and a cleanup function.
 * @throws When the runtime or a grammar cannot be loaded.
 */
export async function treeSitterStructure() {
  const require = createRequire(import.meta.url)
  await Parser.init()
  /**
   * Load one grammar shipped with the TypeScript grammar package.
   * @param name - Grammar file stem.
   * @returns The loaded language.
   */
  const grammar = (name: 'typescript' | 'tsx') =>
    Language.load(
      require.resolve('tree-sitter-typescript/tree-sitter-' + name + '.wasm'),
    )
  const [typescript, tsx] = [await grammar('typescript'), await grammar('tsx')]
  const parser = new Parser()
  /**
   * Parse a source file with the grammar for its dialect.
   * @param source - File contents.
   * @param syntax - Selected dialect.
   * @returns The syntax tree. Call `delete()` when finished.
   * @throws When the source has a syntax error.
   */
  function parse(source: string, syntax: Syntax) {
    parser.setLanguage(syntax === 'ts' ? typescript : tsx)
    const tree = parser.parse(source)
    if (tree && !tree.rootNode.hasError) return tree
    tree?.delete()
    throw SyntaxError('tree-sitter could not parse the source')
  }
  return {
    parse,
    /**
     * Parse a source file and evaluate the built-in pattern catalog.
     * @param source - File contents.
     * @param syntax - Selected dialect.
     * @param mode - Which function declarations require JSDoc.
     * @returns Measurements keyed like the Babel evaluation.
     * @throws When the source has a syntax error.
     */
    measure(source: string, syntax: Syntax, mode: Policy['documentation']) {
      const tree = parse(source, syntax)
      try {
        return measureTree(tree.rootNode, mode, patternEntries)
      } finally {
        tree.delete()
      }
    },
    /**
     * Compile a pattern query against the grammar for a dialect, using the
     * tree-sitter binding and layout.
     * @param query - Pattern query.
     * @param syntax - Selected dialect.
     * @returns A compiled query. Call `delete()` when finished.
     * @throws When the printed query is invalid for the grammar.
     */
    query(query: NodeQuery, syntax: Syntax) {
      const text = printQuery(query, treeSitterBinding, treeSitterLayout)
      return new Query(syntax === 'ts' ? typescript : tsx, text)
    },
    /** Release the parser. */
    dispose() {
      parser.delete()
    },
  }
}
