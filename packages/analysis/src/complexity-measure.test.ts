/** @file Test batched measurement, gap reasons and findings for selected files. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults, type Complexity, type SourcePair } from '@commit-fit/domain'
import { analyze } from './analyze-commit.js'
import { measureSelected, type Comparer } from './complexity-measure.js'

describe('complexity-measure.ts', () => {
  const policy = { ...defaults.analysis.complexity, batchFiles: 2, maxBytes: 8 }
  const pair: SourcePair = { before: 'a', after: 'b' }
  const grown: Complexity = {
    before: 1,
    after: 4,
    delta: 3,
    functions: [
      { name: 'f', before: 1, after: 4, delta: 3 },
      { name: 'g', before: 1, after: 2, delta: 1 },
    ],
    observations: [
      {
        name: 'f',
        line: 7,
        kind: 'Long Method',
        before: 0,
        after: 90,
        advice: 'Split it.',
      },
    ],
  }

  /**
   * Build a commit with the given changed paths.
   * @param paths - Changed file paths.
   * @returns Analyzed fixture commit without findings.
   */
  function commit(...paths: string[]) {
    return analyze({
      name: 'Sam',
      email: 's',
      subject: 'refactor',
      message: '',
      date: 'now',
      id: 'abc',
      parents: [],
      diff: '',
      files: paths.map((path) => ({
        path,
        added: 1,
        deleted: 1,
        binary: false,
      })),
    })
  }

  /**
   * Select every given path with one shared comparison.
   * @param compare - Comparison applied to each path.
   * @param paths - Selected paths in file order.
   * @returns Selection keyed by path.
   */
  function select(compare: Comparer, ...paths: string[]) {
    return new Map(paths.map((path) => [path, compare]))
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('measureSelected', () => {
    it('should load sources in bounded batches and total the measured files', () => {
      const compare = vi.fn<Comparer>(() => ({
        before: 1,
        after: 3,
        delta: 2,
        functions: [],
      }))
      const load = vi.fn(
        (paths: string[]) => new Map(paths.map((path) => [path, pair])),
      )
      const input = commit('a.ts', 'skip.md', 'b.ts', 'c.ts')
      const result = measureSelected(
        input,
        select(compare, 'a.ts', 'b.ts', 'c.ts'),
        load,
        policy,
      )
      expect(load.mock.calls).toEqual([[['a.ts', 'b.ts']], [['c.ts']]])
      expect(compare).toHaveBeenCalledTimes(3)
      expect(compare).toHaveBeenCalledWith(pair)
      expect(result.complexity).toEqual({
        before: 3,
        after: 9,
        delta: 6,
        measured: 3,
      })
      expect(result.files.map((file) => file.complexity?.delta)).toEqual([
        2,
        undefined,
        2,
        2,
      ])
    })

    it('should report observations before increases at the warning threshold', () => {
      const input = commit('a.test.ts')
      const result = measureSelected(
        input,
        select(() => grown, 'a.test.ts'),
        () => new Map([['a.test.ts', pair]]),
        { ...policy, warnIncrease: 3 },
      )
      expect(result.findings).toEqual([
        {
          rule: 'Long Method',
          location: {
            path: 'a.test.ts',
            line: 7,
            symbol: 'f',
            basis: 'measurement',
            before: 0,
            after: 90,
            test: true,
          },
          severity: 'medium',
          detail: 'a.test.ts L7 · f · 0 → 90 · Split it.',
        },
        {
          rule: 'Complexity increase',
          location: {
            path: 'a.test.ts',
            symbol: 'f',
            basis: 'measurement',
            before: 1,
            after: 4,
            test: true,
          },
          severity: 'medium',
          detail:
            'a.test.ts · f grew from 1 to 4. Check branch coverage. Try Fowler’s Decompose Conditional to name the decision and separate its outcomes.',
        },
      ])
    })

    it('should measure a merge without reporting findings', () => {
      const input = commit('a.ts')
      input.parents = ['one', 'two']
      const result = measureSelected(
        input,
        select(() => grown, 'a.ts'),
        () => new Map([['a.ts', pair]]),
        policy,
      )
      expect(result.findings).toEqual([])
      expect(result.complexity).toMatchObject({ delta: 3, measured: 1 })
    })

    it('should record missing, oversized and unparsable sources as gaps', () => {
      const input = commit('gone.ts', 'old.ts', 'new.ts', 'bad.ts', 'odd.ts')
      const compare = vi.fn<Comparer>((sources) => {
        throw sources.before === 'range'
          ? new RangeError('deep')
          : new SyntaxError('bad')
      })
      const result = measureSelected(
        input,
        select(compare, 'gone.ts', 'old.ts', 'new.ts', 'bad.ts', 'odd.ts'),
        () =>
          new Map([
            ['old.ts', { before: '123456789', after: '' }],
            ['new.ts', { before: '', after: '123456789' }],
            ['bad.ts', pair],
            ['odd.ts', { before: 'range', after: '' }],
          ]),
        { ...policy, batchFiles: 5 },
      )
      expect(result).toBe(input)
      expect(result.complexity).toBeUndefined()
      expect(compare).toHaveBeenCalledTimes(2)
      expect(result.files.map((file) => file.unmeasured)).toEqual([
        'Source missing or too large',
        'Source missing or too large',
        'Source missing or too large',
        'Unable to parse source',
        'Unable to parse source',
      ])
    })

    it('should rethrow an unexpected comparison failure', () => {
      const failure = new TypeError('broken adapter')
      expect(() =>
        measureSelected(
          commit('a.ts'),
          select(() => {
            throw failure
          }, 'a.ts'),
          () => new Map([['a.ts', pair]]),
          policy,
        ),
      ).toThrow(failure)
    })
  })
})
