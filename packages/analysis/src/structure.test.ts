/** @file Test structural risk observations. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { growth, structure } from './structure.js'
import { identifier, traverse } from '@babel/types'
import { parse } from '@babel/parser'
import {
  defaults,
  matchesSearch,
  patternEntries,
  patterns,
  type Pattern,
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
  function visit<Id extends string>(
    code: string,
    catalog: Parameters<typeof structure<Id>>[1],
  ) {
    const shape = structure('off', catalog)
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
  function measure<Id extends string>(
    code: string,
    catalog: Parameters<typeof structure<Id>>[1],
  ) {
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
  function custom(signature: Pattern['signature'], value = 1): Pattern {
    return {
      summary: 'Test pattern.',
      signature,
      threshold: { value },
      remediation: { hint: 'Hint', advice: 'Advice.' },
    }
  }

  /**
   * Build the measurement key for the fixed test scope.
   * @param kind - Pattern identifier.
   * @returns Key used by structure measurements.
   */
  const key = (kind: string) => JSON.stringify(['scope', kind])

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('structure', () => {
    it('should compare structural evidence even at unchanged net complexity and reset nesting across functions', () => {
      expect(() => {
        structure('off', patternEntries).enter(identifier('x'), 'x')
      }).toThrow('source locations')
      const before = 'function run(){for(;;){} while(true){} }'
      const after = 'function run(){for(;;){\nwhile(true){} }}'
      expect(compareComplexity({ before, after }, 'ts')).toMatchObject({
        delta: 0,
        observations: [
          { kind: 'Loop nesting', line: 2, name: 'run', before: 1, after: 2 },
        ],
      })
      for (const code of [
        after,
        'for(;;){function inner(){while(true){}}}',
        'if(x){} if(y){}',
      ])
        expect(
          compareComplexity({ before: after, after: code }, 'js').observations,
        ).toBeUndefined()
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
      expect(c.files[0]?.complexity?.observations?.map((o) => o.kind)).toEqual([
        'Long Method',
        'Nested conditionals',
        'Switch Statements',
      ])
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
      expect(() => structure('off', [['Broken', broken]])).toThrow(
        'Broken: Unknown capture @missing',
      )
    })

    it.each([
      [
        'parameter count',
        { kind: 'count', capture: 'child' },
        'parameter',
        '*',
      ],
      [
        'missing documentation',
        { kind: 'missing', capture: 'child' },
        'documentation',
        '?',
      ],
    ] as const)(
      'should reject a %s anchored outside a function',
      (_, signatureMeasure, role, quantifier) => {
        const misplaced = custom({
          query: {
            role: 'loop',
            capture: 'loop',
            children: [{ role, capture: 'child', quantifier }],
          },
          measure: signatureMeasure,
        })
        expect(() => measure('for(;;){}', [['Misplaced', misplaced]])).toThrow(
          'Parameter and documentation measures need a function scope',
        )
      },
    )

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
  })
})
