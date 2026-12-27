/** @file Test the tree-sitter binding against the real TypeScript grammar. */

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
import { syntaxRoles } from '@commit-fit/domain'
import {
  childrenOf,
  functionLabel,
  parametersOf,
  roleOf,
  treeSitterAdapter,
  treeSitterBinding,
  treeSitterLayout,
  tsxLanguage,
  typescriptLanguage,
} from './tree-sitter-binding.js'
import { lines } from './tree-sitter-adapter.js'

describe('tree-sitter-binding.ts', () => {
  const trees: Tree[] = []
  let parser: Parser

  /**
   * Parse TypeScript and keep the tree for cleanup.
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
    await Parser.init()
    const path = createRequire(import.meta.url).resolve(
      'tree-sitter-typescript/tree-sitter-typescript.wasm',
    )
    parser = new Parser()
    parser.setLanguage(await Language.load(path))
  })
  afterAll(() => {
    for (const tree of trees) tree.delete()
    parser.delete()
  })
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('treeSitterBinding', () => {
    it('should bind every role to grammar node types', () => {
      expect(
        syntaxRoles.filter((role) => !(role in treeSitterBinding)),
      ).toEqual([])
    })

    it('should place parameters, branches, cases and comments as the grammar does', () => {
      expect(treeSitterLayout).toEqual({
        parameter: { via: 'formal_parameters' },
        branch: { via: 'else_clause' },
        case: { via: 'switch_body' },
        documentation: { preceding: true },
      })
    })
  })

  describe('roleOf', () => {
    it.each([
      ['function f() {}', 'function_declaration', 'function'],
      ['const f = function* () {}', 'generator_function', 'function'],
      ['for (const a of b) {}', 'for_in_statement', 'loop'],
      ['do {} while (x)', 'do_statement', 'loop'],
      ['switch (x) { default: }', 'switch_default', 'case'],
      ['function f(a) {}', 'required_parameter', undefined],
      ['function f(): void;', 'function_signature', undefined],
    ] as const)('should classify %j', (source, type, role) => {
      expect(roleOf(first(parse(source), type))).toBe(role)
    })

    it.each([
      ['if (a) {} else if (b) {}', 'branch'],
      ['if (a) {} else { if (b) {} }', 'conditional'],
      ['if (a) if (b) {}', 'conditional'],
    ] as const)('should classify the inner if of %j', (source, role) => {
      const [, inner] = parse(source).descendantsOfType('if_statement')
      expect(inner && roleOf(inner)).toBe(role)
    })
  })

  describe('parametersOf', () => {
    it.each([
      [
        'function f(this: C, a, b?: number, ...c: number[]) {}',
        'function_declaration',
        3,
      ],
      ['const f = x => x', 'arrow_function', 1],
      ['const f = () => 0', 'arrow_function', 0],
      ['function f(a /* note */) {}', 'function_declaration', 1],
    ] as const)(
      'should count runtime parameters in %j',
      (source, type, count) => {
        expect(parametersOf(first(parse(source), type))).toHaveLength(count)
      },
    )
  })

  describe('childrenOf', () => {
    it.each([
      ['if (a) {}', 0],
      ['if (a) {} else {}', 0],
      ['if (a) {} else if (b) {} else if (c) {} else {}', 2],
      ['if (a) {} else { if (b) {} else if (c) {} }', 0],
    ] as const)('should count the else-if chain of %j', (source, count) => {
      const head = first(parse(source), 'if_statement')
      expect(childrenOf(head, 'branch')).toBe(count)
    })

    it.each([
      [
        'switch (x) { case 1: case 2: default: }',
        'switch_statement',
        'case',
        3,
      ],
      ['function f(a, b) {}', 'function_declaration', 'parameter', 2],
      ['for (;;) {}', 'for_statement', 'parameter', 0],
      ['if (a) { if (b) {} }', 'statement_block', 'conditional', 1],
    ] as const)(
      'should count %s children of %s',
      (source, type, role, count) => {
        expect(childrenOf(first(parse(source), type), role)).toBe(count)
      },
    )
  })

  describe('functionLabel', () => {
    it.each([
      ['function run() {}', 'function_declaration', 'run'],
      ['class C { m() {} }', 'method_definition', 'm'],
      ['const o = { [key]() {} }', 'method_definition', 'key'],
      ["const o = { 'w'() {} }", 'method_definition', '(anonymous)'],
      ['class C { #p() {} }', 'method_definition', '(anonymous)'],
      ['const handler = () => {}', 'arrow_function', 'handler'],
      ['const { a } = () => {}', 'arrow_function', '(anonymous)'],
      ['call(() => {})', 'arrow_function', '(anonymous)'],
    ] as const)('should label %j', (source, type, label) => {
      expect(functionLabel(first(parse(source), type))).toBe(label)
    })
  })

  describe('treeSitterAdapter', () => {
    const adapter = treeSitterAdapter('named')

    it('should classify, count and locate nodes like the binding', () => {
      const choice = first(parse('switch (x) { case 1: }'), 'switch_statement')
      expect(adapter.roleOf(choice, undefined)).toBe('switch')
      expect(adapter.childrenOf(choice, 'case')).toBe(1)
      expect(adapter.lines(choice)).toEqual(lines(choice))
    })

    it('should read a contract only for functions', () => {
      const root = parse('/** Run. */\nfunction f(a) { for (;;) {} }')
      const contract = adapter.contract(
        first(root, 'function_declaration'),
        undefined,
      )
      expect(contract?.missing('documentation')).toEqual(new Set(['@param a']))
      expect(
        adapter.contract(first(root, 'for_statement'), undefined),
      ).toBeUndefined()
    })
  })

  describe('typescriptLanguage', () => {
    it.each([
      ['run?.()', 'call_expression', true],
      ['run()', 'call_expression', false],
      ['function f(a = 1) {}', 'required_parameter', true],
      ['function f(a) {}', 'required_parameter', false],
      ['function f(a?: number) {}', 'optional_parameter', false],
      ['if (a) {}', 'if_statement', true],
    ] as const)(
      'should decide whether %j adds a path',
      (source, type, adds) => {
        expect(typescriptLanguage.decides?.(first(parse(source), type))).toBe(
          adds,
        )
      },
    )

    it('should read TypeScript with its own grammar and JSX with TSX', () => {
      expect(typescriptLanguage.grammar.file).toBe(
        'tree-sitter-typescript.wasm',
      )
      expect(tsxLanguage).toEqual({
        ...typescriptLanguage,
        grammar: {
          package: 'tree-sitter-typescript',
          file: 'tree-sitter-tsx.wasm',
        },
      })
    })
  })
})
