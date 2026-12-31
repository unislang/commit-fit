/** @file Verify reconstruction of alternating rounds, unavailable measurements and paired invariants. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import fc from 'fast-check'
import { compare, verifyPairs } from './paired.js'

describe('paired.ts', () => {
  const trial = {
    variant: 'baseline' as const,
    acceptance: 1 as const,
    complexity: 4,
    measuredPaths: ['a', 'b'],
    tokens: 100,
    elapsedMs: 100,
    modelCalls: 1,
    toolCalls: 1,
    tools: {},
    failures: [],
    referenceMatch: 1,
  }

  const candidate = {
    ...trial,
    variant: 'candidate' as const,
    complexity: 12,
    measuredPaths: ['b', 'a'],
  }

  const task = {
    id: 'task',
    oracle: 'docker' as const,
    commits: ['a'],
    trials: [trial, candidate, candidate, trial],
    summary: [
      {
        metric: 'complexity',
        medianSaved: 8,
        medianPercent: 200,
        pairs: 2,
        wins: 2,
        losses: 0,
      },
    ],
  }

  /**
   * Read one metric's saving from a comparison.
   * @param result - Paired comparison.
   * @param metric - Metric identifier.
   * @returns Saved amount, or undefined for an unknown metric.
   */
  function saved(result: ReturnType<typeof compare>, metric: string) {
    return result.reductions.find((row) => row.metric === metric)?.saved
  }

  /**
   * Convert a pass flag to an acceptance score.
   * @param passes - Whether the trial was accepted.
   * @returns One for an accepted trial, otherwise zero.
   */
  function outcome(passes: boolean) {
    return passes ? (1 as const) : (0 as const)
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compare', () => {
    it('should compare only nonempty identical measured sets and skip failed or partial costs', () => {
      const scopes = [undefined, [], ['a'], ['b', 'b'], ['a', 'z']]
      const unavailable = scopes.map(() => null)
      expect(
        scopes.map((measuredPaths) =>
          saved(compare({ ...trial, measuredPaths }, candidate), 'complexity'),
        ),
      ).toEqual(unavailable)
      expect(
        scopes.map((measuredPaths) =>
          saved(compare(trial, { ...candidate, measuredPaths }), 'complexity'),
        ),
      ).toEqual(unavailable)
      expect(
        compare({ ...trial, tokens: 0 }, candidate).reductions[0],
      ).toMatchObject({ metric: 'tokens', percent: null })
      expect(
        compare(trial, { ...candidate, acceptance: 0 }).reductions.every(
          (r) => r.saved === null,
        ),
      ).toBe(true)
    })
    it('should reverse savings when accepted rounds swap', () => {
      const sums = Array.from({ length: 90 }, (_, index) => {
        const i = index + 1
        const a = { ...trial, tokens: i, inputTokens: i, outputTokens: 0 }
        const b = {
          ...candidate,
          tokens: 91 - i,
          inputTokens: 0,
          outputTokens: 91 - i,
        }
        const reverse = compare(b, a)
        return compare(a, b).reductions.map(
          (row) => Number(row.saved) + Number(saved(reverse, row.metric)),
        )
      })
      expect(sums).toHaveLength(90)
      expect(sums.flat().filter((sum) => sum !== 0)).toEqual([])
    })
  })

  describe('verifyPairs', () => {
    it('should rebuild alternating pairs and reject conflicting summaries', () => {
      const result = verifyPairs(task)
      expect(result.discrepancies).toEqual(['complexity'])
      expect(result.summary.at(-1)).toMatchObject({
        medianSaved: -8,
        medianPercent: -200,
        losses: 2,
        pairs: 2,
      })
      expect(
        verifyPairs({ ...task, summary: result.summary }).discrepancies,
      ).toEqual([])
      expect(
        verifyPairs({
          ...task,
          summary: [
            {
              ...{
                medianSaved: null,
                medianPercent: null,
                pairs: 0,
                wins: 0,
                losses: 0,
              },
              metric: 'garbage',
            },
          ],
        }).discrepancies,
      ).toEqual(['garbage'])
      expect(
        verifyPairs({ ...task, trials: [trial] }).summary.every(
          (m) => m.pairs === 0,
        ),
      ).toBe(true)
    })

    it('should omit incomplete cost observations', () => {
      const a = { ...trial, inputTokens: 50, outputTokens: 50 }
      const costs = ['inputTokens', 'outputTokens'] as const
      expect(
        costs.flatMap((key) => [
          saved(compare({ ...a, [key]: undefined }, a), key),
          saved(compare(a, { ...a, [key]: undefined }), key),
        ]),
      ).toEqual([null, null, null, null])
      expect(
        [[], undefined].map((empty) => {
          const unmeasured = { ...a, measuredPaths: empty }
          const result = compare(unmeasured, unmeasured)
          return [saved(result, 'complexity'), saved(result, 'tokens')]
        }),
      ).toEqual([
        [null, 0],
        [null, 0],
      ])
      const partials = [
        compare({ ...a, tokens: null }, a),
        compare(a, { ...a, tokens: null }),
      ]
      expect(
        partials.flatMap((partial) =>
          partial.reductions.slice(0, 3).map((r) => [r.saved, r.percent]),
        ),
      ).toEqual(Array.from({ length: 6 }, () => [null, null]))
      expect(partials.map((partial) => saved(partial, 'complexity'))).toEqual([
        0, 0,
      ])
      expect(
        compare({ ...a, acceptance: 0 }, a).reductions.every(
          (row) => row.saved === null,
        ),
      ).toBe(true)
      expect(
        verifyPairs({ ...task, trials: [trial, trial] }).summary.every(
          (r) => r.pairs === 0,
        ),
      ).toBe(true)
    })
    it('should count ties separately and take medians independently of input order and missing percent denominators', () => {
      const trials = [5, 20, -8, 0, 42].flatMap((amount) => [
        trial,
        { ...candidate, tokens: 100 - amount },
      ])
      const first = verifyPairs({ ...task, trials }).summary[0]
      expect(first).toMatchObject({
        pairs: 5,
        wins: 3,
        losses: 1,
        medianSaved: 5,
        medianPercent: 5,
      })
      const next = verifyPairs({
        ...task,
        trials: [...trials, { ...trial, tokens: 0 }, candidate],
      }).summary[0]
      expect(next).toMatchObject({
        pairs: 6,
        wins: 3,
        losses: 2,
        medianSaved: 2.5,
        medianPercent: 5,
      })
    })
    it('should measure complexity only on successful comparable rounds', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.tuple(
              fc.boolean(),
              fc.boolean(),
              fc.boolean(),
              fc.nat(1000),
              fc.nat(1000),
            ),
            { minLength: 1, maxLength: 15 },
          ),
          (rounds) => {
            const trials = rounds.flatMap(([reversed, passes, same, a, b]) => {
              const left = { ...trial, complexity: a }
              const right = {
                ...candidate,
                acceptance: outcome(passes),
                measuredPaths: same ? ['b', 'a'] : ['c', 'a'],
                complexity: b,
              }
              return reversed ? [right, left] : [left, right]
            })
            const result = verifyPairs({ ...task, trials, summary: [] })
            const changes = rounds
              .filter(([, passes, same]) => passes && same)
              .map(([, , , a, b]) => a - b)
            const expected = {
              pairs: changes.length,
              wins: changes.filter((n) => n > 0).length,
              losses: changes.filter((n) => n < 0).length,
            }
            expect(
              result.summary.find((m) => m.metric === 'complexity'),
            ).toMatchObject(expected)
          },
        ),
        { seed: 273, numRuns: 40 },
      )
    })
  })
})
