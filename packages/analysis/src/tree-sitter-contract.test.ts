/** @file Test JSDoc contracts read from the real tree-sitter TypeScript grammar. */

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
import {
  bindingName,
  parentOf,
  treeSitterContract,
} from './tree-sitter-contract.js'
import { parametersOf } from './tree-sitter-binding.js'
import { first, grammarSession } from './tree-sitter.fixtures.js'

describe('tree-sitter-contract.ts', () => {
  const typescript = grammarSession('typescript')
  const { parse } = typescript

  /**
   * Read the missing documentation of the first function of a type after
   * observing every node inside it.
   * @param source - Source text.
   * @param type - Function node type.
   * @param mode - Documentation policy.
   * @returns Missing documentation elements.
   */
  function missing(
    source: string,
    type: string,
    mode: 'off' | 'exports' | 'named',
  ) {
    const fn = first(parse(source), type)
    const contract = treeSitterContract(fn, parametersOf(fn), mode)
    for (const node of [
      fn,
      ...fn.descendantsOfType(['return_statement', 'throw_statement']),
    ])
      contract.observe(node)
    return [...contract.missing('documentation')].sort()
  }

  beforeAll(typescript.open)
  afterAll(typescript.close)
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('treeSitterContract', () => {
    it.each([
      [
        'an export with full JSDoc',
        '/**\n * Run.\n * @param a - A.\n * @returns B.\n */\nexport function f(a) { return a }',
        'function_declaration',
        'exports',
        [],
      ],
      [
        'an undocumented export',
        'export const f = (a) => a',
        'arrow_function',
        'exports',
        ['@param a', '@returns', 'description'],
      ],
      [
        'a default export',
        'export default () => 1',
        'arrow_function',
        'exports',
        ['@returns', 'description'],
      ],
      [
        'a local helper under exports mode',
        'function f(a) {}',
        'function_declaration',
        'exports',
        [],
      ],
      [
        'a local helper under named mode',
        'function f(a) { throw Error() }',
        'function_declaration',
        'named',
        ['@param a', '@throws', 'description'],
      ],
      [
        'any function when off',
        'export function f(a) {}',
        'function_declaration',
        'off',
        [],
      ],
      [
        'a file header',
        '/** @file Header. */\nfunction f() {}',
        'function_declaration',
        'named',
        ['description'],
      ],
      [
        'a tag-only comment',
        '/** @returns X. */\nfunction f() { return 1 }',
        'function_declaration',
        'named',
        ['description'],
      ],
      [
        'a line comment',
        '// Run.\nfunction f() {}',
        'function_declaration',
        'named',
        ['description'],
      ],
      [
        'a variable initializer',
        'const f = function () { return; }',
        'function_expression',
        'named',
        ['description'],
      ],
      [
        'a documented class method behind a decorator',
        'class C {\n  /** Run. */\n  @dec m() {}\n}',
        'method_definition',
        'named',
        [],
      ],
      [
        'a private method',
        'class C { #m(a) {} }',
        'method_definition',
        'named',
        [],
      ],
      [
        'an object property',
        'const o = { k: (a) => {} }',
        'arrow_function',
        'named',
        ['@param a', 'description'],
      ],
      [
        'a class field',
        'class C { k = (a) => {} }',
        'arrow_function',
        'named',
        ['@param a', 'description'],
      ],
      [
        'a private class field',
        'class C { #k = (a) => {} }',
        'arrow_function',
        'named',
        [],
      ],
      ['a callback argument', 'call((a) => {})', 'arrow_function', 'named', []],
      [
        'a JSDoc on the function itself',
        'const f = /** Run. */ () => {}',
        'arrow_function',
        'named',
        [],
      ],
      [
        'a generator declaration',
        'function* g(a) {}',
        'generator_function_declaration',
        'named',
        ['@param a', 'description'],
      ],
    ] as const)('should report %s', (_, source, type, mode, expected) => {
      expect(missing(source, type, mode)).toEqual(expected)
    })

    it('should reject roles other than documentation', () => {
      const fn = first(parse('function f() {}'), 'function_declaration')
      const contract = treeSitterContract(fn, [], 'named')
      expect(() => contract.missing('parameter')).toThrow(
        'The tree-sitter binding measures missing documentation only',
      )
    })
  })

  describe('parentOf', () => {
    it.each([
      ['const f = ((() => 1))', 'variable_declarator'],
      ['const f = () => 1', 'variable_declarator'],
      ['call(() => 1)', 'arguments'],
    ])('should skip parentheses in %j', (source, type) => {
      expect(parentOf(first(parse(source), 'arrow_function'))?.type).toBe(type)
    })
  })

  describe('bindingName', () => {
    it.each([
      ['function f(a) {}', 'a'],
      ['function f(a = 1) {}', 'a'],
      ['function f(...rest) {}', 'rest'],
      ['function f(a?: number) {}', 'a'],
      ['function f({ a }) {}', undefined],
      ['class C { constructor(private a) {} }', undefined],
      ['class C { constructor(readonly a) {} }', undefined],
      ['const f = a => a', 'a'],
    ] as const)('should name the parameter in %j', (source, name) => {
      const root = parse(source)
      const fn = root.descendantsOfType([
        'function_declaration',
        'method_definition',
        'arrow_function',
      ])[0]
      expect(fn && parametersOf(fn).map(bindingName)).toEqual([name])
    })
  })
})
