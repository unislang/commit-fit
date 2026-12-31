/** @file Test complexity deltas, exclusions and repeat measurement. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  babelSnapshot,
  compareComplexity,
  compareSnapshots,
  measureComplexity,
} from './complexity.js'
import { changedCommit as commit } from './complexity.fixtures.js'
import { defaults, settingsSchema, matchesSearch } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

describe('complexity.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('babelSnapshot', () => {
    const source = 'function a(x){ if (x) return 1 }\nconst b = () => 0'

    it('should score each function and measure its structure', () => {
      const { scores, shape } = babelSnapshot(source, 'ts', 'off')
      expect(scores).toEqual(
        new Map([
          ['a', 2],
          ['b', 1],
        ]),
      )
      expect(
        shape.measurements.get('["a","Long Parameter List"]'),
      ).toMatchObject({
        line: 1,
        value: 1,
      })
    })

    it('should measure missing documentation under the given mode', () => {
      const key = '["a","Missing function documentation"]'
      const named = babelSnapshot(source, 'ts', 'named').shape.measurements
      const off = babelSnapshot(source, 'ts', 'off').shape.measurements
      expect(named.get(key)).toMatchObject({ value: 3 })
      expect(off.get(key)).toMatchObject({ value: 0 })
    })

    it('should throw for source the dialect cannot parse', () => {
      expect(() => babelSnapshot('const x = <div />', 'ts', 'off')).toThrow(
        SyntaxError,
      )
    })
  })

  describe('compareComplexity', () => {
    it('should report offsetting changes, keep nested functions independent and skip type declarations', () => {
      const result = compareComplexity(
        {
          before: 'function a(){if(x)return 1} function b(){}',
          after: 'type T = string; function a(){} function b(){if(x)return 1}',
        },
        'ts',
      )
      expect(result).toEqual({
        before: 3,
        after: 3,
        delta: 0,
        functions: [
          { name: 'a', before: 2, after: 1, delta: -1 },
          { name: 'b', before: 1, after: 2, delta: 1 },
        ],
      })
      const nested = compareComplexity(
        {
          before: '',
          after:
            'class A { read(){ const choose = (x:number)=> x ? 1 : 2; return choose(1) } }',
        },
        'ts',
      )
      expect(nested.functions).toMatchObject([
        { name: 'read', after: 1 },
        { name: 'read.choose', after: 2 },
      ])
      expect(
        compareComplexity({ before: 'function removed() {}', after: '' }, 'js')
          .delta,
      ).toBe(-1)
    })
    it('should count branching constructs without counting strings or comments', () => {
      const source =
        'function run(x=0){ /* if (x) */ const label="if"; while(x) {x--} do{x++}while(x); for(;;) break; for(const i in x) break; for(const j of x) break; try{}catch{} switch(x){case 0:break;case 1:break;default:break;} return x&&x?1:0 }'
      expect(compareComplexity({ before: '', after: source }, 'js').after).toBe(
        12,
      )
      const callbacks = compareComplexity(
        {
          before: '',
          after:
            'if (a) x ||= a?.b?.(); x = 1; items.map(()=>1);items.map(()=>2)',
        },
        'js',
      )
      expect(callbacks.functions).toMatchObject([
        { name: '(module)', after: 5 },
        { name: '(anonymous)', after: 1 },
        { name: '(anonymous) #2', after: 1 },
      ])
      expect(
        compareComplexity(
          {
            before: '',
            after: 'const View = (p:Props) => <i>{p.ok && p.name}</i>',
          },
          'tsx',
        ).after,
      ).toBe(2)
    })
  })

  describe('compareSnapshots', () => {
    it('should diff scores by function and report structural growth', () => {
      const left = {
        scores: new Map([['a', 2]]),
        shape: { measurements: new Map() },
      }
      const right = {
        scores: new Map([
          ['a', 2],
          ['b', 3],
        ]),
        shape: { measurements: new Map() },
      }
      expect(
        compareSnapshots(left, right, defaults.analysis.complexity),
      ).toEqual({
        before: 2,
        after: 5,
        delta: 3,
        functions: [{ name: 'b', before: 0, after: 3, delta: 3 }],
      })
    })
  })

  describe('measureComplexity', () => {
    it('should measure a grammar language through the supplied scorer', () => {
      const grammar = vi.fn((source: string) => ({
        scores: new Map([['f', source ? 3 : 1]]),
        shape: { measurements: new Map() },
      }))
      const pair = { before: '', after: 'def f(): ...' }
      const result = measureComplexity(
        commit('job.py'),
        () => new Map([['job.py', pair]]),
        defaults.analysis.complexity,
        grammar,
      )
      expect(grammar.mock.calls).toEqual([
        ['', 'python', defaults.analysis.complexity],
        ['def f(): ...', 'python', defaults.analysis.complexity],
      ])
      expect(result.files[0]?.complexity).toMatchObject({ before: 1, after: 3 })
    })

    it('should record a grammar language as unsupported without a scorer', () => {
      const load = vi.fn(() => new Map())
      const result = measureComplexity(commit('job.py'), load)
      expect(load).toHaveBeenCalledTimes(0)
      expect(result.files[0]?.unmeasured).toBe(
        'Excluded, binary or unsupported',
      )
    })

    it('should skip binaries, excluded files, missing blobs and either broken revision', () => {
      let c = commit(
        'a.ts',
        'b.ts',
        'x.txt',
        'bundle.min.js',
        'logo.js',
        'bad.ts',
        'missing.ts',
        'new\nline.ts',
        'extra.js',
      )
      const logo = c.files[4]
      assertFixture(logo, 'missing fixture')
      logo.binary = true
      c = measureComplexity(
        c,
        () =>
          new Map([
            ['a.ts', { before: 'const f=()=>1', after: 'const f=()=>2' }],
            ['b.ts', { before: '12345678901234567890', after: '' }],
            ['bad.ts', { before: 'function {', after: 'const f=()=>1' }],
            ['extra.js', { before: '', after: '12345678901234567890' }],
          ]),
        { ...defaults.analysis.complexity, maxBytes: 18 },
      )
      expect(c.complexity).toEqual({
        before: 1,
        after: 1,
        delta: 0,
        measured: 1,
      })
      expect(c.files.filter((f) => f.unmeasured)).toHaveLength(8)
      const unsupported = commit('README.md')
      const result = measureComplexity(unsupported, () => {
        throw Error('Unexpected read')
      })
      expect(result.complexity).toBeUndefined()
    })
    it('should override language paths and flag increases at threshold even if net complexity falls', () => {
      let c = commit('job.custom', 'b.custom')
      const {
        analysis: { complexity: policy },
      } = settingsSchema.parse({
        analysis: {
          complexity: {
            languages: [{ match: '**/*.custom', syntax: 'js' }],
            warnIncrease: 2,
          },
        },
      })
      /**
       * Supply custom syntax and exclusion fixtures.
       * @returns Source pairs for configured paths.
       */
      const read = () =>
        new Map([
          [
            'job.custom',
            {
              before: 'function old(){if(x&&y)return}',
              after: 'function newer(){if(x)return}',
            },
          ],
          ['b.custom', { before: '', after: 'let x=1' }],
        ])
      c = measureComplexity(c, read, { ...policy, enabled: false })
      expect(c.complexity).toBeUndefined()
      c = measureComplexity(c, read, policy)
      expect(c.complexity?.delta).toBe(-1)
      expect(matchesSearch(c, 'newer')).toBe(true)
      expect(c.findings).toContainEqual(
        expect.objectContaining({ rule: 'Complexity increase' }),
      )
      const merge = commit('job.custom')
      merge.parents = ['one', 'two']
      const measuredMerge = measureComplexity(merge, read, policy)
      expect(measuredMerge.findings).toHaveLength(0)
    })
    it('should bound source requests and still compares the last paths in a large change', () => {
      let c = commit(
        ...Array.from({ length: 1201 }, (_, i) => String(i) + '.ts'),
      )
      let calls = 0
      c = measureComplexity(c, (paths) => {
        calls++
        expect(paths.length).toBeLessThanOrEqual(32)
        return new Map(
          paths.map((path) => [
            path,
            { before: '', after: 'function f(){if(x)return}' },
          ]),
        )
      })
      expect(calls).toBe(38)
      expect(c.complexity).toMatchObject({ measured: 1201 })
      expect(c.files.at(-1)).toMatchObject({ complexity: { delta: 2 } })
    })
    it('should replace old measurements without mutating frozen inputs', () => {
      const input = commit('a.ts')
      Object.freeze(input)
      Object.freeze(input.files[0])
      Object.freeze(input.findings)
      /**
       * Return the same source pair for repeated measurement.
       * @returns Deterministic source map.
       */
      const read = () =>
        new Map([
          [
            'a.ts',
            {
              before: '',
              after: 'function f(x){if(x && x.a && x.b && x.c)return 1}',
            },
          ],
        ])
      const first = measureComplexity(input, read)
      expect(first.findings).toHaveLength(1)
      expect(measureComplexity(first, read)).toEqual(first)
      const missing = measureComplexity(first, () => new Map())
      expect(missing.complexity).toBeUndefined()
      expect(missing.findings).toEqual([])
      expect(missing.files.map((file) => file.complexity)).toEqual([undefined])
      expect(first.files).toMatchObject([{ complexity: { delta: 5 } }])
      expect(() =>
        measureComplexity(input, read, {
          ...defaults.analysis.complexity,
          batchFiles: 0,
        }),
      ).toThrow(RangeError)
    })
  })
})
