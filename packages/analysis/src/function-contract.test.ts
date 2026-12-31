/** @file Test contract gaps and parameter pressure independently of cyclomatic changes. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  defaults,
  type DocumentationMode,
  type SourcePair,
} from '@commit-fit/domain'
import { compareComplexity } from './complexity.js'

describe('function-contract.ts', () => {
  /**
   * List the structural observations of one comparison.
   * @param pair - Base and updated source.
   * @param documentation - Documentation scope.
   * @returns Observations, or none when the comparison reports no growth.
   */
  function structural(pair: SourcePair, documentation: DocumentationMode) {
    const policy = { ...defaults.analysis.complexity, documentation }
    return compareComplexity(pair, 'ts', policy).observations ?? []
  }

  /**
   * Compare TypeScript sources with the configured contract policy.
   * @param after - Updated source.
   * @param before - Base source.
   * @param documentation - Documentation scope.
   * @returns Structural changes only.
   */
  function observe(
    after: string,
    before = '',
    documentation: DocumentationMode = 'exports',
  ) {
    return structural({ before, after }, documentation)
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('functionContract', () => {
    it('should count optional, defaulted and rest positions, excluding a TypeScript receiver', () => {
      const five = 'function f(this:Thing,a,b,c,d,e?){}'
      const six = 'function f(this:Thing,a,b,c,d,e?,...rest:string[]){}'
      expect(observe(five)).toEqual([])
      expect(observe(six, five)).toMatchObject([
        { kind: 'Long Parameter List', before: 5, after: 6 },
      ])
      expect(observe(six, six)).toEqual([])
      expect(observe(five, six)).toEqual([])
      expect(
        compareComplexity(
          { before: '', after: 'function f(a=1,b=2){}' },
          'ts',
          {
            ...defaults.analysis.complexity,
            maxParameters: 1,
          },
        ).observations?.[0]?.after,
      ).toBe(2)
    })
    it('should find new or lost export contracts while ignoring anonymous nested callbacks and type-only positions', () => {
      const fn =
        'export function f(this:T,a=1,...b:string[]){if(a)throw Error();return b}'
      const documented =
        '/** Work. @param a - count @param b - extras @returns items @throws on failure */\n' +
        fn
      expect(observe(documented)).toEqual([])
      expect(observe(fn, documented)).toMatchObject([
        {
          kind: 'Missing function documentation',
          before: 0,
          after: 5,
        },
      ])
      expect(
        observe(fn, documented).map((o) => o.advice.includes('@param b')),
      ).toEqual([true])
      expect(observe(fn, fn)).toEqual([])
      expect(observe(fn, '', 'off')).toEqual([])
      expect(
        observe('/** @file Header. */\nexport const f = (a:number)=>a'),
      ).toMatchObject([{ name: 'f', after: 3 }])
      expect(
        observe(
          '// Ordinary\nexport default function run(){ [1].map(x=>{throw Error()}) }',
        ),
      ).toMatchObject([{ after: 1 }])
      expect(
        observe(
          '/** Set up. */ export function run(){[1].map(x=>{throw Error()});return}',
        ),
      ).toEqual([])
      expect(
        observe('/** @param x - input */ export function f(x){}'),
      ).toMatchObject([{ after: 1 }])
      expect(
        observe(
          '/** Use. @param {number} [x=1] - value @return value */ export const f=(x=1)=>x',
        ),
      ).toEqual([])
      expect(observe('export const f=({x}:{x:number})=>x')).toMatchObject([
        { after: 2 },
      ])
    })
    it('should inspect methods, class fields and named properties', () => {
      const code =
        'const local=()=>1; function f(){}; const a={m(){},n:()=>2};class A{ method(){};foo=()=>3 }; [1].map(x=>x+1)'
      expect(observe(code)).toEqual([])
      expect(observe(code, '', 'named')).toHaveLength(6)
    })
  })
})
