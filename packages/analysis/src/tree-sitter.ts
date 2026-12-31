/** @file Measure structural patterns and complexity with tree-sitter's WebAssembly parser, kept apart from the package index so only hosts that load grammars bundle it. */

import { createRequire } from 'node:module'
import { Language, Parser, Query, type Node, type Tree } from 'web-tree-sitter'
import {
  patternEntries,
  printQuery,
  syntaxes,
  type DocumentationMode,
  type NodeQuery,
  type Syntax,
} from '@commit-fit/domain'
import { structure, type Catalog } from './structure.js'
import { grammarReader, type GrammarLanguage } from './tree-sitter-adapter.js'
import { tsxLanguage, typescriptLanguage } from './tree-sitter-binding.js'
import { pythonLanguage } from './tree-sitter-python.js'
import { goLanguage } from './tree-sitter-go.js'
import { functionNames } from './function-names.js'

type Visitor = { enter(node: Node): void; exit(node: Node): void }

/** Resolve a file shipped in a package to a path the runtime can read. */
export type Locate = (file: { package: string; file: string }) => string

export {
  treeSitterAdapter,
  treeSitterBinding,
  treeSitterLayout,
} from './tree-sitter-binding.js'

/** The grammar that reads each language. JavaScript uses the TSX grammar. */
export const grammarLanguages: Readonly<Record<Syntax, GrammarLanguage>> = {
  js: tsxLanguage,
  jsx: tsxLanguage,
  ts: typescriptLanguage,
  tsx: tsxLanguage,
  python: pythonLanguage,
  go: goLanguage,
}

/** The runtime's own WebAssembly file, which hosts must ship with grammars. */
export const runtimeFile = {
  package: 'web-tree-sitter',
  file: 'web-tree-sitter.wasm',
}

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
 * Add one path to a function's score, starting from one for a scope that
 * has no score yet.
 * @param scores - Cyclomatic scores by function.
 * @param scope - Name of the function that holds the decision.
 */
function addPath(scores: Map<string, number>, scope: string) {
  scores.set(scope, (scores.get(scope) ?? 1) + 1)
}

/**
 * Score every function and evaluate a pattern catalog over one parsed tree,
 * naming functions and attributing decisions as the Babel walk does.
 * @param root - Program node.
 * @param language - Grammar that parsed the tree.
 * @param mode - Which functions require documentation.
 * @param catalog - Ordered patterns to evaluate. Missing-documentation
 * patterns are skipped for a grammar without a contract reader.
 * @returns Cyclomatic scores by function and the pattern measurements.
 */
export function snapshotTree<Id extends string>(
  root: Node,
  language: GrammarLanguage,
  mode: DocumentationMode,
  catalog: Catalog<Id>,
) {
  const reader = grammarReader(language)
  // Without a contract reader, a grammar cannot measure missing documentation.
  const measured = language.contract
    ? catalog
    : catalog.filter(([, p]) => p.signature.measure.kind !== 'missing')
  const shape = structure(reader.adapter(mode), measured)
  const scores = new Map<string, number>()
  const names = functionNames()
  walk(root, {
    /**
     * Enter a node, opening a scope for functions and counting decisions.
     * @param node - Node being entered.
     */
    enter(node) {
      if (reader.roleOf(node) === 'function')
        scores.set(names.enter(language.label(node)), 1)
      shape.enter(node, names.current(), undefined)
      if (reader.decides(node)) addPath(scores, names.current())
    },
    /**
     * Leave a node, closing the scope of a function.
     * @param node - Node being left.
     */
    exit(node) {
      shape.exit(node, undefined)
      if (reader.roleOf(node) === 'function') names.leave()
    },
  })
  return { scores, shape }
}

/**
 * Resolve a packaged file through Node's module resolution.
 * @param file - Package and file name.
 * @returns Absolute path inside the installed package.
 * @throws When the package or file is not installed.
 */
const installed: Locate = (file) =>
  createRequire(import.meta.url).resolve(file.package + '/' + file.file)

/**
 * Load the grammar of each language, sharing a grammar file between the
 * languages that use it.
 * @param selected - Languages to load.
 * @param locate - Resolver for packaged files.
 * @returns Grammar for each loaded language.
 * @throws When a grammar cannot be loaded.
 */
async function loadGrammars(selected: readonly Syntax[], locate: Locate) {
  const grammars = new Map<string, Language>()
  const loaded = new Map<Syntax, Language>()
  for (const syntax of selected) {
    const { grammar } = grammarLanguages[syntax]
    const language =
      grammars.get(grammar.file) ?? (await Language.load(locate(grammar)))
    grammars.set(grammar.file, language)
    loaded.set(syntax, language)
  }
  return loaded
}

/**
 * Choose how to find packaged files.
 * @param locate - Host resolver, when the host supplies one.
 * @returns The host resolver, or Node's module resolution.
 */
function locatorOf(locate: Locate | undefined) {
  return locate ?? installed
}

/**
 * Release a tree that cannot be used and report the failure.
 * @param tree - Tree with a syntax error, or null without a tree.
 * @throws Always, as the source could not be parsed.
 */
function rejectTree(tree: Tree | null): never {
  tree?.delete()
  throw SyntaxError('tree-sitter could not parse the source')
}

/**
 * Load the WebAssembly runtime and the grammars for some languages once.
 * @param options - Languages to load, all by default, and how to find files.
 * @returns Parsers for measuring, scoring and querying, and a cleanup function.
 * @throws When the runtime or a grammar cannot be loaded.
 */
export async function treeSitterStructure(
  options: {
    syntaxes?: readonly Syntax[] | undefined
    locate?: Locate | undefined
  } = {},
) {
  const locate = locatorOf(options.locate)
  await Parser.init({
    /**
     * Point the runtime at its own WebAssembly file.
     * @returns Path of the runtime file.
     */
    locateFile: () => locate(runtimeFile),
  })
  const loaded = await loadGrammars(options.syntaxes ?? syntaxes, locate)
  return treeSitterParsers(loaded)
}

/**
 * Share one parser across the loaded grammars.
 * @param loaded - Grammar for each loaded language.
 * @returns Grammar lookup, parse and release functions.
 */
function grammarParser(loaded: ReadonlyMap<Syntax, Language>) {
  const parser = new Parser()
  /**
   * Find the loaded grammar for a language.
   * @param syntax - Selected language.
   * @returns The grammar.
   * @throws When the language was not loaded.
   */
  function grammar(syntax: Syntax) {
    const language = loaded.get(syntax)
    if (!language) throw Error('No tree-sitter grammar loaded for ' + syntax)
    return language
  }
  return {
    grammar,
    /**
     * Parse a source file with the grammar for its language.
     * @param source - File contents.
     * @param syntax - Selected language.
     * @returns The syntax tree. Call `delete()` when finished.
     * @throws When the language is not loaded or the source has a syntax error.
     */
    parse: (source: string, syntax: Syntax) => {
      parser.setLanguage(grammar(syntax))
      const tree = parser.parse(source)
      if (tree && !tree.rootNode.hasError) return tree
      return rejectTree(tree)
    },
    /** Release the parser. */
    dispose: () => {
      parser.delete()
    },
  }
}

/**
 * Wrap loaded grammars in synchronous parse, measure, score and query calls.
 * @param loaded - Grammar for each loaded language.
 * @returns Parser-backed functions and a cleanup function.
 */
function treeSitterParsers(loaded: ReadonlyMap<Syntax, Language>) {
  const { grammar, parse, dispose } = grammarParser(loaded)
  /**
   * Parse a source file, then score functions and evaluate the built-in catalog.
   * @param source - File contents.
   * @param syntax - Selected language.
   * @param mode - Which functions require documentation.
   * @returns Cyclomatic scores and pattern measurements.
   * @throws When the source cannot be parsed.
   */
  function snapshot(source: string, syntax: Syntax, mode: DocumentationMode) {
    const tree = parse(source, syntax)
    try {
      const language = grammarLanguages[syntax]
      return snapshotTree(tree.rootNode, language, mode, patternEntries)
    } finally {
      tree.delete()
    }
  }
  return {
    parse,
    snapshot,
    /**
     * Parse a source file and evaluate the built-in pattern catalog.
     * @param source - File contents.
     * @param syntax - Selected language.
     * @param mode - Which functions require documentation.
     * @returns Measurements keyed like the Babel evaluation.
     * @throws When the source cannot be parsed.
     */
    measure: (source: string, syntax: Syntax, mode: DocumentationMode) =>
      snapshot(source, syntax, mode).shape.measurements,
    /**
     * Compile a pattern query against the grammar for a language.
     * @param query - Pattern query.
     * @param syntax - Selected language.
     * @returns A compiled query. Call `delete()` when finished.
     * @throws When the language is not loaded or the query is invalid.
     */
    query(query: NodeQuery, syntax: Syntax) {
      const { binding, layout } = grammarLanguages[syntax]
      return new Query(grammar(syntax), printQuery(query, binding, layout))
    },
    dispose,
  }
}
