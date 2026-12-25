/** @file Test the Python grammar description against the real tree-sitter Python grammar. */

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
import {
  hasReceiver,
  pythonLabel,
  pythonLanguage,
  pythonParameters,
} from './tree-sitter-python.js'

describe('tree-sitter-python.ts', () => {
  const trees: Tree[] = []
  let parser: Parser

  /**
   * Parse Python and keep the tree for cleanup.
   * @param source - Source text.
   * @returns Program node.
   * @throws When the grammar cannot produce a tree.
   */
  function parse(source: string) {
    const tree = parser.parse(source)
    if (!tree) throw Error('No tree')
    trees.push(tree)
    return tree.rootNode
  }

  /**
   * Find the last named node of a type in document order, skipping keywords.
   * @param root - Subtree to search.
   * @param type - Node type.
   * @returns The node.
   * @throws When no node has the type.
   */
  function last(root: Node, type: string) {
    // Keywords such as `lambda` share a type name with the node they open.
    const node = root
      .descendantsOfType(type)
      .filter(({ isNamed }) => isNamed)
      .at(-1)
    if (!node) throw Error('No ' + type)
    return node
  }

  beforeAll(async () => {
    await Parser.init()
    parser = new Parser()
    parser.setLanguage(
      await Language.load(
        createRequire(import.meta.url).resolve(
          'tree-sitter-python/tree-sitter-python.wasm',
        ),
      ),
    )
  })
  afterAll(() => {
    for (const tree of trees) tree.delete()
    parser.delete()
  })
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('hasReceiver', () => {
    it.each([
      ['class K:\n  def m(self): pass', true],
      ['class K:\n  @classmethod\n  def m(cls): pass', true],
      ['class K:\n  @staticmethod\n  def m(a): pass', false],
      ['def f(self): pass', false],
      ['def outer():\n  def inner(self): pass', false],
    ])('should report whether %j has a receiver', (source, expected) => {
      expect(hasReceiver(last(parse(source), 'function_definition'))).toBe(
        expected,
      )
    })
  })

  describe('pythonParameters', () => {
    it.each([
      ['def f(a, /, b, *, c, d: int = 2, *args, **kw): pass', 6],
      ['class K:\n  def m(self, a, b): pass', 2],
      ['def f(): pass', 0],
      ['def f(a,  # note\n      b): pass', 2],
      ['def run() -> int: pass', 0],
    ])('should count the parameters a caller passes in %j', (source, count) => {
      const fn = last(parse(source), 'function_definition')
      expect(pythonParameters(fn)).toHaveLength(count)
    })
  })

  describe('pythonLabel', () => {
    it.each([
      ['def run(): pass', 'run'],
      ['def run() -> int: pass', 'run'],
      ['class K:\n  @property\n  def size(self) -> int: pass', 'size'],
    ])('should label %j by its name', (source, label) => {
      const fn = last(parse(source), 'function_definition')
      expect(pythonLabel(fn)).toBe(label)
    })
  })

  describe('pythonLanguage', () => {
    it.each([
      ['match a:\n  case _: pass', false],
      ['match a:\n  case _ if b: pass', true],
      ['match a:\n  case 1 | 2: pass', true],
      ['match a:\n  case [_, _]: pass', true],
    ])('should decide whether the case in %j adds a path', (source, adds) => {
      expect(pythonLanguage.decides?.(last(parse(source), 'case_clause'))).toBe(
        adds,
      )
    })

    it('should treat other decision nodes as paths', () => {
      expect(
        pythonLanguage.decides?.(last(parse('if a: pass'), 'if_statement')),
      ).toBe(true)
    })

    it('should not measure documentation', () => {
      expect(pythonLanguage.contract).toBeUndefined()
      expect(pythonLanguage.binding.documentation).toBeUndefined()
    })
  })
})
