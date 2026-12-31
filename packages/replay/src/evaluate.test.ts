/** @file Test paired replay statistics and comparison coverage. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { compare, evaluateComplexity, summarize } from './evaluate.js'
import type { Trial } from './mastra/workflows/pr-replay/trial.schema.js'
import { defaults } from '@commit-fit/domain'

describe('evaluate.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compare', () => {
    it('should withhold unmeasured and failing savings', () => {
      const a: Trial = {
        variant: 'baseline',
        completed: true,
        passed: true,
        changed: true,
        tokens: 20,
        inputTokens: 15,
        outputTokens: 5,
        modelCalls: 2,
        toolCalls: 0,
        elapsedMs: 80,
        acceptance: 1,
        referenceMatch: 1,
        evaluationMs: 0,
        measuredFiles: 2,
        measuredPaths: ['a', 'b'],
        tools: {},
        failures: [],
        complexity: 4,
        complexityDelta: 1,
        edits: [],
      }
      const b: Trial = {
        ...a,
        variant: 'candidate',
        tokens: 10,
        measuredFiles: 1,
        measuredPaths: ['a'],
      }
      expect(compare(a, b).reductions[0]).toMatchObject({
        saved: 10,
        percent: 50,
      })
      expect(compare(a, b).reductions.at(-1)).toMatchObject({ saved: null })
      expect(compare(a, { ...b, tokens: null }).reductions[1]).toMatchObject({
        saved: null,
      })
      expect(compare({ ...a, tokens: null }, b).reductions[2]).toMatchObject({
        saved: null,
      })
      expect(
        compare(a, { ...b, acceptance: 0 }).reductions.every(
          (r) => r.saved === null,
        ),
      ).toBe(true)
      const task = {
        id: '1',
        prompt: 'x',
        files: ['a.ts', 'b.ts'],
        context: [],
      }
      expect(
        evaluateComplexity(
          task,
          new Map([['a.ts', 'function a(){}']]),
          new Map([['b.ts', 'function b(){if(x)return}']]),
          defaults,
        ),
      ).toMatchObject({ complexityDelta: 1 })
      expect(
        evaluateComplexity(
          { ...task, files: ['README.md'] },
          new Map(),
          new Map(),
          defaults,
        ).complexity,
      ).toBeNull()
    })
  })

  describe('summarize', () => {
    it('should summarize ties and incomplete trials', () => {
      expect(
        summarize([
          {
            eligible: false,
            reductions: [{ metric: 'tokens', saved: null, percent: null }],
          },
        ])[0],
      ).toMatchObject({ pairs: 0 })
      expect(summarize([])[0]).toMatchObject({ medianSaved: null })
      const pair = {
        eligible: true,
        reductions: [{ metric: 'tokens' as const, saved: -2, percent: -10 }],
      }
      expect(summarize([pair])[0]).toMatchObject({ losses: 1, medianSaved: -2 })
      expect(summarize([pair, pair])[0]).toMatchObject({ medianPercent: -10 })
    })
  })
})
