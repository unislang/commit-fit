/** @file Test the grammar-neutral tree-sitter readers against the real Python and TypeScript grammars. */

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { createRequire } from 'node:module'
import { Language, Parser, type Node, type Tree } from 'web-tree-sitter'
import { grammarReader, lines } from './tree-sitter-adapter.js'
import { pythonLanguage } from './tree-sitter-python.js'
import { typescriptLanguage } from './tree-sitter-binding.js'

describe('tree-sitter-adapter.ts', () => {
  const trees: Tree[] = []
  const python = grammarReader(pythonLanguage)
  const typescript = grammarReader(typescriptLanguage)
  let parser: Parser
  let grammars: { python: Language; typescript: Language }

  /**
   * Parse source with one grammar and keep the tree for cleanup.
   * @param source - Source text.
   * @param grammar - Grammar to use.
   * @returns Program node.
   * @throws When the grammar cannot produce a tree.
   */
  function parse(source: string, grammar: keyof typeof grammars = 'python') {
    parser.setLanguage(grammars[grammar])
    const tree = parser.parse(source)
    if (!tree) throw Error('No tree')
    trees.push(tree)
    return tree.rootNode
  }

  /**
   * Find the first named node of a type in document order.
   * @param root - Subtree to search.
   * @param type - Node type.
   * @returns The node.
   * @throws When no node has the type.
   */
  function first(root: Node, type: string) {
    const [node] = root.descendantsOfType(type)
    if (!node) throw Error('No ' + type)
    return node
  }

  beforeAll(async () => {
    const require = createRequire(import.meta.url)
    await Parser.init()
    parser = new Parser()
    grammars = {
      python: await Language.load(
        require.resolve('tree-sitter-python/tree-sitter-python.wasm'),
      ),
      typescript: await Language.load(
        require.resolve('tree-sitter-typescript/tree-sitter-typescript.wasm'),
      ),
    }
  })
  afterAll(() => {
    for (const tree of trees) tree.delete()
    parser.delete()
  })
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('lines', () => {
    it('should report one-based start and end lines', () => {
      const fn = first(parse('\ndef f():\n    pass\n'), 'function_definition')
      expect(lines(fn)).toEqual({ start: { line: 2 }, end: { line: 3 } })
    })
  })

  describe('grammarReader', () => {
    it.each([
      ['def f(): pass', 'function_definition', 'function'],
      ['while a: pass', 'while_statement', 'loop'],
      ['match a:\n  case 1: pass', 'case_clause', 'case'],
      ['if a: pass\nelif b: pass', 'elif_clause', 'branch'],
      ['if a: pass\nelse:\n  if b: pass', 'block', undefined],
      ['def f(a): pass', 'identifier', undefined],
    ] as const)('should classify %j as %s', (source, type, role) => {
      expect(python.roleOf(first(parse(source), type))).toBe(role)
    })

    it.each([
      [
        'match a:\n  case 1: pass\n  case 2: pass',
        'match_statement',
        'case',
        2,
      ],
      ['def f(a, b): pass', 'function_definition', 'parameter', 2],
      ['while a: pass', 'while_statement', 'parameter', 0],
      ['if a:\n  if b: pass', 'block', 'conditional', 1],
      [
        'if a: pass\nelif b: pass\nelif c: pass\nelse: pass',
        'if_statement',
        'branch',
        2,
      ],
      [
        'if a: pass\nelse:\n  if b: pass\n  elif c: pass',
        'if_statement',
        'branch',
        0,
      ],
    ] as const)(
      'should count the %s children of %s by role',
      (source, type, role, count) => {
        expect(python.childrenOf(first(parse(source), type), role)).toBe(count)
      },
    )

    it.each([
      ['if a: pass', 'if_statement', true],
      ['x = a and b', 'boolean_operator', true],
      ['x = a + b', 'binary_operator', false],
      ['match a:\n  case _: pass', 'case_clause', false],
      ['x = a', 'assignment', false],
    ] as const)(
      'should decide whether %j adds a path',
      (source, type, adds) => {
        expect(python.decides(first(parse(source), type))).toBe(adds)
      },
    )

    it.each([
      ['if (a) {} else if (b) {} else if (c) {}', 2],
      ['if (a) {} else { if (b) {} }', 0],
    ] as const)(
      'should follow a TypeScript else-if chain in %j',
      (source, count) => {
        const head = first(parse(source, 'typescript'), 'if_statement')
        expect(typescript.childrenOf(head, 'branch')).toBe(count)
      },
    )

    it('should count decision types without a filter', () => {
      const { decides, ...plain } = pythonLanguage
      expect(decides).toBeDefined()
      const reader = grammarReader(plain)
      const wildcard = first(parse('match a:\n  case _: pass'), 'case_clause')
      expect(reader.decides(wildcard)).toBe(true)
    })

    it('should read a contract only from functions of a grammar that has one', () => {
      const root = parse(
        '/** Run. */\nfunction f(a) { for (;;) {} }',
        'typescript',
      )
      const adapter = typescript.adapter('named')
      const contract = adapter.contract(
        first(root, 'function_declaration'),
        undefined,
      )
      expect(contract?.missing('documentation')).toEqual(new Set(['@param a']))
      expect(
        adapter.contract(first(root, 'for_statement'), undefined),
      ).toBeUndefined()
    })

    it('should read no contract from a grammar without one', () => {
      const adapter = python.adapter('named')
      const fn = first(parse('def f(a): pass'), 'function_definition')
      expect(adapter.contract(fn, undefined)).toBeUndefined()
      expect(adapter.lines(fn)).toEqual(lines(fn))
    })
  })
})
