/** @file Verify tree-sitter measurements match Babel and that every printed query compiles. */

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
import * as ast from '@babel/types'
import type { Node } from 'web-tree-sitter'
import { patternEntries, patternIds } from '@commit-fit/domain'
import { parseModule } from './complexity.js'
import { structure } from './structure.js'
import { babelAdapter, functionLabel } from './babel-binding.js'
import { functionNames } from './function-names.js'
import { childrenOf, roleOf } from './tree-sitter-binding.js'
import { treeSitterStructure, walk } from './tree-sitter.js'

describe('tree-sitter.ts', () => {
  // Synthetic code covering syntax the repository's own sources rarely use.
  const fixture = [
    '/** Doc.\n * @param a - A. */',
    'export function top(a, b, c, d, e, f) {',
    '  for (const x of a) { for (;;) { while (b) {} } }',
    '  if (a) { if (b) { if (c) {} } } else if (e) {}',
    '}',
    'export const arrow = x => x',
    'export default function (this: unknown, p?: number, ...rest: string[]) {',
    '  switch (p) { case 1: case 2: default: }',
    '}',
    'class K {',
    '  constructor(private q, readonly r) {}',
    '  #hidden(a) {}',
    '  get z() { return 1 }',
    '  [computed](a) { throw Error() }',
    "  'str'(a) {}",
    '  field = (a) => a',
    '  #pf = (a) => a',
    '  m(a): void',
    '  m(a) {}',
    '}',
    'const o = { method(a) { return a }, prop: function (b) {}, gen: function* () {} }',
    'function* g() { do { yield 1 } while (true) }',
    'function over(a: number): void',
    'function over(a) { return }',
  ].join('\n')
  // Babel drops parentheses that tree-sitter keeps as nodes.
  const parenthesized = [
    'export const wrapped = (() => 1)',
    'export default (function (a) { return a })',
    'const o = { k: ((a) => {}) }',
    'const inner = ((x) => { if (x) { if (x) {} } })',
  ].join('\n')
  // Valid JavaScript, so it parses as js, jsx, ts and tsx.
  const portable = [
    '/** Doc. */',
    'export function top(a, b = 1, ...c) {',
    '  for (const x of a) { while (b) { if (x) {} } }',
    '  switch (a) { case 1: default: }',
    '  return c',
    '}',
    'export const arrow = x => { throw x }',
    'class K { #h(a) {} m(a) { return a } f = (a) => a }',
    'const o = { method(a) {}, prop: function (b) {} }',
  ].join('\n')
  const modes = ['off', 'exports', 'named'] as const
  let ts: Awaited<ReturnType<typeof treeSitterStructure>>

  /**
   * Reduce measurements to comparable text.
   * @param measurements - Measurements keyed by function and pattern.
   * @returns Line, value and sorted missing elements per key.
   */
  function flat(
    measurements: ReadonlyMap<
      string,
      { line: number; value: number; missing?: Set<string> }
    >,
  ) {
    return Object.fromEntries(
      [...measurements].map(([key, m]) => [
        key,
        [m.line, m.value, ...[...(m.missing ?? [])].sort()].join(' '),
      ]),
    )
  }

  /**
   * Measure source with the Babel walk that complexity analysis uses.
   * @param source - Source text.
   * @param mode - Documentation policy.
   * @param syntax - Parser dialect.
   * @returns Measurements keyed by function and pattern.
   */
  function babel(
    source: string,
    mode: (typeof modes)[number],
    syntax: 'js' | 'jsx' | 'ts' | 'tsx' = 'ts',
  ) {
    const shape = structure(babelAdapter(mode), patternEntries)
    const names = functionNames()
    ast.traverse(parseModule(source, syntax), {
      /**
       * Enter a node, naming functions.
       * @param node - Node being entered.
       * @param ancestors - Enclosing nodes.
       */
      enter(node, ancestors) {
        if (ast.isFunction(node))
          names.enter(functionLabel(node, ancestors.at(-1)?.node))
        shape.enter(node, names.current(), ancestors)
      },
      /**
       * Leave a node, closing function scopes.
       * @param node - Node being left.
       */
      exit(node) {
        shape.exit(node)
        if (ast.isFunction(node)) names.leave()
      },
    })
    return shape.measurements
  }

  /**
   * Collect the nodes of a tree in walk order.
   * @param root - Program node.
   * @returns Entered and left node types.
   */
  function events(root: Node) {
    const seen: string[] = []
    walk(root, {
      /**
       * Record entry.
       * @param node - Node being entered.
       */
      enter: (node) => {
        seen.push('+' + node.type)
      },
      /**
       * Record exit.
       * @param node - Node being left.
       */
      exit: (node) => {
        seen.push('-' + node.type)
      },
    })
    return seen
  }

  /**
   * Collect every named node in walk order.
   * @param root - Program node.
   * @returns Visited nodes.
   */
  function visited(root: Node) {
    const nodes: Node[] = []
    walk(root, {
      /**
       * Record entry.
       * @param node - Node being entered.
       */
      enter: (node) => {
        nodes.push(node)
      },
      /** Ignore exits. */
      exit: () => {
        // Only entries are collected.
      },
    })
    return nodes
  }

  beforeAll(async () => {
    ts = await treeSitterStructure()
  })
  afterAll(() => {
    ts.dispose()
  })
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('walk', () => {
    it('should enter parents first, leave them last and skip anonymous tokens', () => {
      const tree = ts.parse('f(a)', 'ts')
      expect(events(tree.rootNode)).toEqual([
        '+program',
        '+expression_statement',
        '+call_expression',
        '+identifier',
        '-identifier',
        '+arguments',
        '+identifier',
        '-identifier',
        '-arguments',
        '-call_expression',
        '-expression_statement',
        '-program',
      ])
      tree.delete()
    })

    it('should visit an empty program once', () => {
      const tree = ts.parse('', 'ts')
      expect(events(tree.rootNode)).toEqual(['+program', '-program'])
      tree.delete()
    })
  })

  describe('measureTree', () => {
    it.each(modes)(
      'should match Babel on edge-case syntax in %s mode',
      (mode) => {
        const expected = flat(babel(fixture, mode))
        expect(Object.keys(expected).length).toBeGreaterThan(40)
        expect(flat(ts.measure(fixture, 'ts', mode))).toEqual(expected)
      },
    )

    it.each(modes)(
      'should match Babel on parenthesized functions in %s mode',
      (mode) => {
        expect(flat(ts.measure(parenthesized, 'ts', mode))).toEqual(
          flat(babel(parenthesized, mode)),
        )
      },
    )

    it.each(
      (['js', 'jsx', 'ts', 'tsx'] as const).flatMap((syntax) =>
        modes.map((mode) => [syntax, mode] as const),
      ),
    )(
      'should match Babel on portable code as %s in %s mode',
      (syntax, mode) => {
        const expected = flat(babel(portable, mode, syntax))
        expect(Object.keys(expected).length).toBeGreaterThan(10)
        expect(flat(ts.measure(portable, syntax, mode))).toEqual(expected)
      },
    )
  })

  describe('treeSitterStructure', () => {
    it.each([
      ['ts', 'const f = <T,>(x: T) => x'],
      ['tsx', 'const f = () => <div>{x}</div>'],
      ['jsx', 'const f = () => <div />'],
      ['js', 'function f(a) { return a }'],
    ] as const)(
      'should parse %s with the matching grammar',
      (syntax, source) => {
        expect(
          Object.keys(flat(ts.measure(source, syntax, 'named'))),
        ).toContain(JSON.stringify(['f', 'Long Method']))
      },
    )

    it('should reject a source with a syntax error', () => {
      expect(() => ts.measure('function (', 'ts', 'named')).toThrow(
        'tree-sitter could not parse the source',
      )
    })

    it.each(
      patternIds.flatMap((id) =>
        (['ts', 'tsx'] as const).map((s) => [id, s] as const),
      ),
    )('should compile the %s query for the %s grammar', (id, syntax) => {
      const entry = patternEntries.find(([key]) => key === id)
      const query = entry && ts.query(entry[1].signature.query, syntax)
      expect(query?.captureNames).toContain(
        entry?.[1].signature.measure.capture,
      )
      query?.delete()
    })

    it.each(patternIds)(
      'should match the %s query root once per adapter anchor',
      (id) => {
        const entry = patternEntries.find(([key]) => key === id)
        const tree = ts.parse(fixture, 'ts')
        const query = entry && ts.query(entry[1].signature.query, 'ts')
        const root = entry?.[1].signature.query
        const matched = new Set(
          (query?.captures(tree.rootNode) ?? [])
            .filter(({ name }) => name === root?.capture)
            .map(({ node }) => node.id),
        )
        const expected = visited(tree.rootNode)
          .filter((node) => roleOf(node) === root?.role)
          .map(({ id }) => id)
        expect(expected.length).toBeGreaterThan(0)
        expect([...matched].sort()).toEqual(expected.sort())
        query?.delete()
        tree.delete()
      },
    )

    it.each([
      ['Switch Statements', 'switch', 'case', []],
      // A query cannot exclude a `this` annotation without predicates, and a
      // bare `x => x` parameter has no parameter list to match.
      [
        'Long Parameter List',
        'function',
        'parameter',
        ['arrow_function 0/1', 'function_expression 3/2'],
      ],
    ] as const)(
      'should capture %s children as the adapter counts them, except known cases',
      (id, root, capture, divergent) => {
        const entry = patternEntries.find(([key]) => key === id)
        const tree = ts.parse(fixture, 'ts')
        const query = entry && ts.query(entry[1].signature.query, 'ts')
        // A `*` capture yields one match per partial repetition, so merge
        // the distinct children captured for each root node.
        const children = new Map<number, { node: Node; ids: Set<number> }>()
        for (const { captures } of query?.matches(tree.rootNode) ?? [])
          for (const { node } of captures.filter(({ name }) => name === root))
            children.set(node.id, {
              node,
              ids: new Set([
                ...(children.get(node.id)?.ids ?? []),
                ...captures
                  .filter(({ name }) => name === capture)
                  .map((c) => c.node.id),
              ]),
            })
        const rows = [...children.values()].map(({ node, ids }) => ({
          node,
          query: ids.size,
        }))
        const differing = rows
          .filter(({ node, query: n }) => childrenOf(node, capture) !== n)
          .map(
            ({ node, query: n }) =>
              node.type +
              ' ' +
              String(n) +
              '/' +
              String(childrenOf(node, capture)),
          )
        expect(rows.length).toBeGreaterThan(0)
        expect(differing.sort()).toEqual(divergent)
        query?.delete()
        tree.delete()
      },
    )

    it('should count adapter children that the query cannot express', () => {
      const tree = ts.parse(fixture, 'ts')
      const [arrow] = tree.rootNode.descendantsOfType('arrow_function')
      const [main] = tree.rootNode.descendantsOfType('function_declaration')
      expect(arrow && childrenOf(arrow, 'parameter')).toBe(1)
      expect(main && childrenOf(main, 'parameter')).toBe(6)
      tree.delete()
    })
  })
})
