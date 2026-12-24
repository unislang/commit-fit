/** @file Test structural risk observations. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { structure } from './structure.js'
import { identifier, traverse } from '@babel/types'
import { parse } from '@babel/parser'
import {
  defaults,
  matchesSearch,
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
   * @returns Measured values keyed by function name and pattern.
   * @throws When a contract measure is anchored outside a function.
   */
  function measure(code: string, catalog: Parameters<typeof structure>[1]) {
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
    return new Map(
      [...shape.measurements].map(([key, entry]) => [key, entry.value]),
    )
  }

  /**
   * Re-anchor a shared pattern on a different signature.
   * @param base - Shared pattern to copy.
   * @param signature - Replacement signature.
   * @returns Pattern with the same guidance and the new signature.
   */
  function variant(base: Pattern, signature: Pattern['signature']): Pattern {
    return { ...base, signature }
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('structure', () => {
    it('should compare structural evidence even at unchanged net complexity and reset nesting across functions', () => {
      expect(() => {
        structure().enter(identifier('x'), 'x')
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
        measure(code, { 'Loop nesting': patterns['Loop nesting'] }),
      ).toEqual(new Map([[JSON.stringify(['scope', 'Loop nesting']), 2]]))
    })

    it('should read an unmeasured depth as zero', () => {
      const depth = variant(patterns['Switch Statements'], {
        anchor: 'switch',
        scope: 'function',
        measure: { kind: 'depth', role: 'loop' },
      })
      expect(
        measure('switch(x){case 1:}', { 'Switch Statements': depth }),
      ).toEqual(new Map())
      expect(
        measure('for(;;){switch(x){case 1:}}', { 'Switch Statements': depth }),
      ).toEqual(new Map([[JSON.stringify(['scope', 'Switch Statements']), 1]]))
    })

    it.each([
      ['parameter count', { kind: 'count', role: 'parameter' }],
      ['missing documentation', { kind: 'missing', role: 'documentation' }],
    ] as const)(
      'should reject a %s anchored outside a function',
      (_, signatureMeasure) => {
        const misplaced = variant(patterns['Loop nesting'], {
          anchor: 'loop',
          scope: 'function',
          measure: signatureMeasure,
        })
        expect(() =>
          measure('for(;;){}', { 'Loop nesting': misplaced }),
        ).toThrow('Parameter and documentation measures need a function scope')
      },
    )
  })
})
