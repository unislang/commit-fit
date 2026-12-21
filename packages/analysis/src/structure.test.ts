/** @file Test structural risk observations. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { structure } from './structure.js'
import { identifier } from '@babel/types'
import { defaults, matchesSearch } from '@commit-fit/domain'
import { compareComplexity, measureComplexity } from './complexity.js'
import { analyze } from './analyze-commit.js'

describe('structure.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('structure', () => {
    it('should compare structural evidence even at unchanged net complexity and resets nesting across functions', () => {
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
  })
})
