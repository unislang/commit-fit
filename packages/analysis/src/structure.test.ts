/** @file Test structural risk observations. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  growth,
  structure,
  type Catalog,
  type SyntaxAdapter,
} from './structure.js'
import { babelAdapter } from './babel-binding.js'
import { identifier, traverse } from '@babel/types'
import { parse } from '@babel/parser'
import {
  defaults,
  matchesSearch,
  patternEntries,
  patterns,
  type Pattern,
  type SyntaxRole,
  type Signature,
} from '@commit-fit/domain'
import { compareComplexity, measureComplexity } from './complexity.js'
import { analyze } from './analyze-commit.js'

describe('structure.ts', () => {
  /**
   * Traverse a module with structure visitors that evaluate a custom catalog.
   * @param code - JavaScript source.
   * @param catalog - Patterns to evaluate.
   * @returns Visitors and their measurements after the traversal.
   * @throws When a contract measure is anchored outside a function.
   */
  function visit<Id extends string>(code: string, catalog: Catalog<Id>) {
    const shape = structure(babelAdapter('off'), catalog)
    traverse(parse(code), {
      /**
       * Attribute every node to one fixed scope name.
       * @param node - Current syntax node.
       * @param ancestors - Enclosing nodes supplied by Babel.
       */
      enter(node, ancestors) {
        shape.enter(node, 'scope', ancestors)
      },
      exit: shape.exit,
    })
    return shape
  }

  /**
   * Measure a module and keep only the values.
   * @param code - JavaScript source.
   * @param catalog - Patterns to evaluate.
   * @returns Measured values keyed by function name and pattern.
   * @throws When a contract measure is anchored outside a function.
   */
  function measure<Id extends string>(code: string, catalog: Catalog<Id>) {
    return new Map(
      [...visit(code, catalog).measurements].map(([key, entry]) => [
        key,
        entry.value,
      ]),
    )
  }

  /**
   * Define a test pattern from a signature alone.
   * @param signature - Query and measure to evaluate.
   * @param value - Fixed reporting threshold.
   * @returns Pattern with placeholder guidance.
   */
  function custom(signature: Signature, value = 1): Pattern {
    return {
      summary: 'Test pattern.',
      signature,
      threshold: { value },
      rationale: 'Test threshold.',
      remediation: { hint: 'Hint', advice: 'Advice.' },
      translations: {
        es: { summary: 'Patrón de prueba.', hint: 'Pista', advice: 'Consejo.' },
      },
    }
  }

  /**
   * Build the measurement key for the fixed test scope.
   * @param kind - Pattern identifier.
   * @returns Key used by structure measurements.
   */
  const key = (kind: string) => JSON.stringify(['scope', kind])

  type PlainKind = 'fn' | 'loop' | 'block'
  type Plain = {
    kind: PlainKind
    from: number
    to: number
    body: Plain[]
  }
  const plainRoles = new Map<PlainKind, SyntaxRole>([
    ['fn', 'function'],
    ['loop', 'loop'],
  ])
  const plainAdapter: SyntaxAdapter<Plain, undefined> = {
    /**
     * Classify plain nodes by their kind.
     * @param node - Plain node.
     * @returns Function, loop or no role.
     */
    roleOf: (node) => plainRoles.get(node.kind),
    /**
     * Plain nodes have no counted children.
     * @returns Zero.
     */
    childrenOf: () => 0,
    /**
     * Report the node's line span.
     * @param node - Plain node.
     * @returns Start and end lines.
     */
    lines: (node) => ({ start: { line: node.from }, end: { line: node.to } }),
    /**
     * Plain trees carry no documentation contract.
     * @returns No contract.
     */
    contract: () => undefined,
  }
  /**
   * Build a plain loop node on one line.
   * @param from - Source line.
   * @param body - Nested nodes.
   * @returns Loop node.
   */
  const plainLoop = (from: number, body: Plain[] = []): Plain => ({
    kind: 'loop',
    from,
    to: from,
    body,
  })
  const plainTree: Plain = {
    kind: 'fn',
    from: 1,
    to: 9,
    body: [
      plainLoop(2, [plainLoop(3, [plainLoop(4)])]),
      { kind: 'block', from: 5, to: 5, body: [] },
    ],
  }
  /**
   * Visit a plain node and its body depth first.
   * @param shape - Structure visitors.
   * @param node - Plain node.
   */
  function walkPlain(
    shape: ReturnType<typeof structure<string, Plain, undefined>>,
    node: Plain,
  ): void {
    shape.enter(node, 'plain', undefined)
    for (const child of node.body) walkPlain(shape, child)
    shape.exit(node, undefined)
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('structure', () => {
    it('should compare structural evidence even at unchanged net complexity and reset nesting across functions', () => {
      expect(() => {
        structure(babelAdapter('off'), patternEntries).enter(
          identifier('x'),
          'x',
          [],
        )
      }).toThrow('source locations')
      const before = 'function run(){for(;;){} while(true){} }'
      const after = 'function run(){for(;;){\nwhile(true){} }}'
      expect(compareComplexity({ before, after }, 'ts')).toMatchObject({
        delta: 0,
        observations: [
          { kind: 'Loop nesting', line: 2, name: 'run', before: 1, after: 2 },
        ],
      })
      expect(
        [
          after,
          'for(;;){function inner(){while(true){}}}',
          'if(x){} if(y){}',
        ].map(
          (code) =>
            compareComplexity({ before: after, after: code }, 'js')
              .observations,
        ),
      ).toEqual([undefined, undefined, undefined])
      let c = analyze({
        id: 'id',
        parents: [],
        name: 's',
        email: 's',
        date: '',
        subject: 'a',
        message: '',
        files: [{ path: 'x.ts', added: 4, deleted: 0, binary: false }],
        diff: '',
      })
      c = measureComplexity(
        c,
        () =>
          new Map([
            [
              'x.ts',
              {
                before: '',
                after:
                  'function f(x){\nif(x)if(y)if(z)return;\nswitch(x){case 1:break;default:break;}\n}',
              },
            ],
          ]),
        { ...defaults.analysis.complexity, longMethodLines: 4, switchCases: 2 },
      )
      expect(
        c.files
          .flatMap((file) => file.complexity?.observations ?? [])
          .map((o) => o.kind),
      ).toEqual(['Long Method', 'Nested conditionals', 'Switch Statements'])
      expect(matchesSearch({ ...c, findings: [] }, 'strategy')).toBe(true)
      expect(c.findings.some((f) => f.rule === 'Long Method')).toBe(true)
    })

    it('should evaluate only the patterns in a partial catalog', () => {
      const code = 'function f(a,b){ for(;;){ for(;;){} } if(a){} }'
      expect(
        measure(code, [['Loop nesting', patterns['Loop nesting']]]),
      ).toEqual(new Map([[key('Loop nesting'), 2]]))
    })

    it('should evaluate a new pattern defined only as data', () => {
      const wide = custom(
        {
          query: {
            role: 'switch',
            capture: 'switch',
            children: [{ role: 'case', capture: 'case', quantifier: '+' }],
          },
          measure: { kind: 'count', capture: 'case' },
        },
        3,
      )
      const catalog = [['Wide switch', wide]] as const
      const before = visit('switch(x){case 1:case 2:}', catalog)
      const after = visit('switch(x){case 1:case 2:case 3:}', catalog)
      expect(after.measurements.get(key('Wide switch'))?.value).toBe(3)
      expect(growth(before, after, defaults.analysis.complexity)).toEqual([
        {
          name: 'scope',
          line: 1,
          kind: 'Wide switch',
          before: 2,
          after: 3,
          advice: 'Advice.',
        },
      ])
    })

    it.each([
      ['switch(x){}', new Map()],
      ['switch(x){case 1:}', new Map([[key('Case'), 1]])],
    ])('should require a + child before measuring %s', (code, expected) => {
      const required = custom({
        query: {
          role: 'switch',
          capture: 'switch',
          children: [{ role: 'case', capture: 'case', quantifier: '+' }],
        },
        measure: { kind: 'count', capture: 'case' },
      })
      expect(measure(code, [['Case', required]])).toEqual(expected)
    })

    it.each([
      ['function f(){}', new Map()],
      ['function f(a,b){}', new Map([[key('Params'), 2]])],
    ])('should require parameters before measuring %s', (code, expected) => {
      const params = custom({
        query: {
          role: 'function',
          capture: 'function',
          children: [{ role: 'parameter', capture: 'parameter' }],
        },
        measure: { kind: 'count', capture: 'parameter' },
      })
      expect(measure(code, [['Params', params]])).toEqual(expected)
    })

    it('should reject a catalog whose capture is unknown', () => {
      const broken = custom({
        query: { role: 'loop', capture: 'loop' },
        measure: { kind: 'depth', capture: 'missing' },
      })
      expect(() =>
        structure(babelAdapter('off'), [['Broken', broken]]),
      ).toThrow('Broken: Unknown capture @missing')
    })

    it('should count no parameters on an anchor that is not a function', () => {
      const loopParams = custom({
        query: {
          role: 'loop',
          capture: 'loop',
          children: [{ role: 'parameter', capture: 'child', quantifier: '*' }],
        },
        measure: { kind: 'count', capture: 'child' },
      })
      expect(measure('for(;;){}', [['Loop params', loopParams]])).toEqual(
        new Map(),
      )
    })

    it('should reject missing documentation anchored outside a function', () => {
      const misplaced = custom({
        query: {
          role: 'loop',
          capture: 'loop',
          children: [
            { role: 'documentation', capture: 'child', quantifier: '?' },
          ],
        },
        measure: { kind: 'missing', capture: 'child' },
      })
      expect(() => measure('for(;;){}', [['Misplaced', misplaced]])).toThrow(
        'Missing contract measures need a function scope',
      )
    })

    it('should reject a missing measure on a role Babel cannot document', () => {
      const unsupported = custom({
        query: {
          role: 'function',
          capture: 'function',
          children: [{ role: 'case', capture: 'case', quantifier: '?' }],
        },
        measure: { kind: 'missing', capture: 'case' },
      })
      expect(() => measure('function f(){}', [['Cases', unsupported]])).toThrow(
        'The Babel binding measures missing documentation only',
      )
    })

    it('should evaluate patterns through an adapter for a non-Babel tree', () => {
      const shape = structure(plainAdapter, [
        ['Loop nesting', patterns['Loop nesting']],
        ['Long Method', patterns['Long Method']],
      ])
      walkPlain(shape, plainTree)
      expect(
        [...shape.measurements].map(([k, entry]) => [
          k,
          entry.value,
          entry.line,
        ]),
      ).toEqual([
        [JSON.stringify(['plain', 'Long Method']), 9, 1],
        [JSON.stringify(['plain', 'Loop nesting']), 3, 4],
      ])
    })
  })
})
