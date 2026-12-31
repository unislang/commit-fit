/** @file Share a real tree-sitter grammar session and node lookups between the grammar tests. */

import { createRequire } from 'node:module'
import { Language, Parser, type Node, type Tree } from 'web-tree-sitter'

const require = createRequire(import.meta.url)

/** Grammar files by language, resolved from their installed packages. */
const grammarFiles = {
  go: require.resolve('tree-sitter-go/tree-sitter-go.wasm'),
  python: require.resolve('tree-sitter-python/tree-sitter-python.wasm'),
  typescript:
    require.resolve('tree-sitter-typescript/tree-sitter-typescript.wasm'),
}

/** One loaded grammar whose parsed trees are released together. */
export type GrammarSession = {
  /** Load the runtime and the grammar. */
  readonly open: () => Promise<void>
  /** Parse source and keep the tree for cleanup. */
  readonly parse: (source: string) => Node
  /** Release every parsed tree and the parser. */
  readonly close: () => void
}

/**
 * Prepare a session for one grammar. Nothing loads until `open` runs, so the
 * session can be created while a suite is collected.
 * @param grammar - Language whose grammar to load.
 * @param preamble - Text placed before every parsed source.
 * @returns Hooks that open and close the grammar, and its parser.
 */
export function grammarSession(
  grammar: keyof typeof grammarFiles,
  preamble = '',
): GrammarSession {
  const trees: Tree[] = []
  let parser: Parser | undefined

  /**
   * Load the runtime and the grammar, releasing any parser opened earlier.
   * @throws When the runtime or the grammar file cannot be loaded.
   */
  async function open() {
    close()
    await Parser.init()
    parser = new Parser()
    parser.setLanguage(await Language.load(grammarFiles[grammar]))
  }

  /**
   * Parse source and keep the tree for cleanup.
   * @param source - Source text placed after the preamble.
   * @returns Program node.
   * @throws When the session is not open or the grammar produces no tree.
   */
  function parse(source: string) {
    const tree = parser?.parse(preamble + source)
    if (!tree) throw Error('No tree')
    trees.push(tree)
    return tree.rootNode
  }

  /** Release every parsed tree and the parser. */
  function close() {
    for (const tree of trees.splice(0)) tree.delete()
    parser?.delete()
    parser = undefined
  }

  return { open, parse, close }
}

/**
 * Find the first node of a type in document order.
 * @param root - Subtree to search.
 * @param type - Node type.
 * @returns The node.
 * @throws When no node has the type.
 */
export function first(root: Node, type: string) {
  const [node] = root.descendantsOfType(type)
  if (!node) throw Error('No ' + type)
  return node
}

/**
 * Find the last named node of a type in document order. Keywords such as
 * `func` and `lambda` share a type name with the node they open, and are
 * skipped.
 * @param root - Subtree to search.
 * @param type - Node type.
 * @returns The node.
 * @throws When no named node has the type.
 */
export function last(root: Node, type: string) {
  const node = root
    .descendantsOfType(type)
    .filter((candidate) => candidate.isNamed)
    .at(-1)
  if (!node) throw Error('No ' + type)
  return node
}
