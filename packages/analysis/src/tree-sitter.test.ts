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
import type { Node, Query } from 'web-tree-sitter'
import { patternIds, patterns, type SyntaxRole } from '@commit-fit/domain'
import { measureStructure } from './babel-structure.js'
import { childrenOf, roleOf } from './tree-sitter-binding.js'
import {
  grammarLanguages,
  runtimeFile,
  treeSitterStructure,
  walk,
} from './tree-sitter.js'
import { compareComplexity } from './complexity.js'
import { createRequire } from 'node:module'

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
   * List the roles whose nodes a printed query matches for a root role. A
   * query cannot tell the `if` of an `else if` from a nested `if`, so a
   * conditional query also matches branches; the evaluator skips them.
   * @param role - Root role of a pattern query.
   * @returns Roles of the nodes the query matches.
   */
  function queried(role: SyntaxRole | undefined): (SyntaxRole | undefined)[] {
    return role === 'conditional' ? ['conditional', 'branch'] : [role]
  }

  type Captured = Map<number, { node: Node; ids: Set<number> }>

  /**
   * Add the children captured in one match to those known for a root node.
   * @param children - Captured child ids by root node id.
   * @param node - Root node of the match.
   * @param ids - Child node ids captured in the match.
   */
  function merge(children: Captured, node: Node, ids: readonly number[]) {
    const known = children.get(node.id) ?? { node, ids: new Set<number>() }
    for (const id of ids) known.ids.add(id)
    children.set(node.id, known)
  }

  /**
   * Count the distinct children a query captures for each root node. A `*`
   * capture yields one match per partial repetition, so matches are merged.
   * @param query - Compiled pattern query.
   * @param tree - Program node.
   * @param anchor - Capture name of the root nodes.
   * @param capture - Capture name of the children.
   * @returns Each root node with its number of captured children.
   */
  function capturedChildren(
    query: Query,
    tree: Node,
    anchor: string,
    capture: string,
  ) {
    const children: Captured = new Map()
    for (const { captures } of query.matches(tree)) {
      const ids = captures
        .filter(({ name }) => name === capture)
        .map((c) => c.node.id)
      for (const { node } of captures.filter(({ name }) => name === anchor))
        merge(children, node, ids)
    }
    return [...children.values()].map(({ node, ids }) => ({
      node,
      query: ids.size,
    }))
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

  describe('snapshotTree', () => {
    it.each([
      ['edge-case', fixture],
      ['parenthesized', parenthesized],
      ['portable', portable],
    ])('should score %s functions as Babel does', (_, source) => {
      const babel = compareComplexity({ before: '', after: source }, 'ts')
      const scores = ts.snapshot(source, 'ts', 'off').scores
      expect(Object.fromEntries(scores)).toEqual(
        Object.fromEntries(babel.functions.map((f) => [f.name, f.after])),
      )
    })

    it('should score every kind of Python decision', () => {
      // One path each: except, except*, the conditional expression, both
      // comprehension clauses, if, and, or, elif, the guarded case, while
      // and for. The wildcard case adds none.
      const source = [
        'if ready:',
        '    start()',
        'def handle(items, flag):',
        '    try:',
        '        run()',
        '    except ValueError:',
        '        pass',
        '    try:',
        '        run()',
        '    except* OSError:',
        '        pass',
        '    x = a if flag else b',
        '    y = [i for i in items if i]',
        '    if flag and items or x:',
        '        pass',
        '    elif y:',
        '        pass',
        '    match x:',
        '        case 1 if flag:',
        '            pass',
        '        case _:',
        '            pass',
        '    while flag:',
        '        for i in items:',
        '            pass',
      ].join('\n')
      expect(ts.snapshot(source, 'python', 'off').scores).toEqual(
        new Map([
          ['(module)', 2],
          ['handle', 14],
        ]),
      )
    })

    it('should score every kind of Go decision', () => {
      // One path each: if, &&, else if, ||, both for loops, the two non-default
      // expression cases, the type case and the select case. Default cases add
      // none, and the function literal scores on its own.
      const source = [
        'package p',
        'func handle(items []int, a, b bool, v any, ch chan int) {',
        '\tif a && b {',
        '\t} else if a || b {',
        '\t}',
        '\tfor i := 0; i < 3; i++ {',
        '\t}',
        '\tfor range items {',
        '\t}',
        '\tswitch len(items) {',
        '\tcase 1:',
        '\tcase 2:',
        '\tdefault:',
        '\t}',
        '\tswitch v.(type) {',
        '\tcase int:',
        '\t}',
        '\tselect {',
        '\tcase <-ch:',
        '\tdefault:',
        '\t}',
        '\trun := func() {',
        '\t\tif a {',
        '\t\t}',
        '\t}',
        '\trun()',
        '}',
      ].join('\n')
      expect(ts.snapshot(source, 'go', 'off').scores).toEqual(
        new Map([
          ['handle', 11],
          ['handle.run', 2],
        ]),
      )
    })

    it('should skip missing documentation for a grammar without a contract', () => {
      const kinds = [
        ...ts.measure('def f(a): pass', 'python', 'named').values(),
      ].map((m) => m.kind)
      expect(kinds).toEqual(['Long Parameter List', 'Long Method'])
    })

    it.each(modes)(
      'should match Babel on edge-case syntax in %s mode',
      (mode) => {
        const expected = flat(measureStructure(fixture, 'ts', mode))
        expect(Object.keys(expected).length).toBeGreaterThan(40)
        expect(flat(ts.measure(fixture, 'ts', mode))).toEqual(expected)
      },
    )

    it.each(modes)(
      'should match Babel on parenthesized functions in %s mode',
      (mode) => {
        expect(flat(ts.measure(parenthesized, 'ts', mode))).toEqual(
          flat(measureStructure(parenthesized, 'ts', mode)),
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
        const expected = flat(measureStructure(portable, syntax, mode))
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

    it('should load only the requested grammars, through the locator', async () => {
      const locate = vi.fn((file: { package: string; file: string }) =>
        createRequire(import.meta.url).resolve(file.package + '/' + file.file),
      )
      const python = await treeSitterStructure({ syntaxes: ['python'], locate })
      expect(locate).toHaveBeenCalledTimes(1)
      expect(locate).toHaveBeenCalledWith(grammarLanguages.python.grammar)
      expect(() => python.parse('x', 'ts')).toThrow(
        'No tree-sitter grammar loaded for ts',
      )
      expect(python.snapshot('def f(): pass', 'python', 'off').scores).toEqual(
        new Map([['f', 1]]),
      )
      python.dispose()
    })

    it('should share one grammar between dialects that use it', async () => {
      const locate = vi.fn((file: { package: string; file: string }) =>
        createRequire(import.meta.url).resolve(file.package + '/' + file.file),
      )
      const scripts = await treeSitterStructure({
        syntaxes: ['js', 'jsx', 'tsx'],
        locate,
      })
      expect(locate.mock.calls).toEqual([[grammarLanguages.tsx.grammar]])
      scripts.dispose()
    })

    it('should name the runtime file hosts must ship', () => {
      expect(runtimeFile).toEqual({
        package: 'web-tree-sitter',
        file: 'web-tree-sitter.wasm',
      })
    })

    it.each(
      patternIds
        .filter((id) => id !== 'Missing function documentation')
        .flatMap((id) => [[id, 'python'] as const, [id, 'go'] as const])
        .filter(
          ([id, syntax]) => id !== 'Switch Statements' || syntax !== 'go',
        ),
    )('should compile the %s query for the %s grammar', (id, syntax) => {
      const { signature } = patterns[id]
      const query = ts.query(signature.query, syntax)
      expect(query.captureNames).toContain(signature.measure.capture)
      query.delete()
    })

    it('should refuse the Go switch query, as no case type fits every switch', () => {
      // A type switch holds only type cases, and tree-sitter rejects an
      // alternation that names a child its parent cannot hold.
      expect(() =>
        ts.query(patterns['Switch Statements'].signature.query, 'go'),
      ).toThrow('Bad pattern structure')
    })

    it.each(['python', 'go'] as const)(
      'should refuse a documentation query for %s',
      (syntax) => {
        expect(() =>
          ts.query(
            patterns['Missing function documentation'].signature.query,
            syntax,
          ),
        ).toThrow('The binding has no node type for the documentation role')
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
      const { signature } = patterns[id]
      const query = ts.query(signature.query, syntax)
      expect(query.captureNames).toContain(signature.measure.capture)
      query.delete()
    })

    it.each(patternIds)(
      'should match the %s query root once per adapter anchor or branch',
      (id) => {
        const root = patterns[id].signature.query
        const tree = ts.parse(fixture, 'ts')
        const query = ts.query(root, 'ts')
        const matched = new Set(
          query
            .captures(tree.rootNode)
            .filter(({ name }) => name === root.capture)
            .map(({ node }) => node.id),
        )
        const expected = visited(tree.rootNode)
          .filter((node) => queried(root.role).includes(roleOf(node)))
          .map(({ id }) => id)
        expect(expected.length).toBeGreaterThan(0)
        expect([...matched].sort()).toEqual(expected.sort())
        query.delete()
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
        const tree = ts.parse(fixture, 'ts')
        const query = ts.query(patterns[id].signature.query, 'ts')
        const rows = capturedChildren(query, tree.rootNode, root, capture)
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
        query.delete()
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
