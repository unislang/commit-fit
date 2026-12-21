/** @file Verify paired guidance comparisons count failed costs and suppress misleading gains. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import type { Experiment } from '@commit-fit/domain'
import { replayOutcomes } from './replay-outcomes.js'

describe('replay-outcomes.ts', () => {
  type Task = Experiment['results'][number]

  const trial = {
    variant: 'baseline' as const,
    acceptance: 1 as const,
    complexity: 10,
    measuredPaths: ['a.ts'],
    tokens: 100,
    elapsedMs: 100,
    modelCalls: 5,
    toolCalls: 10,
    referenceMatch: 1,
    failures: [],
    tools: {},
  }

  const candidate = {
    ...trial,
    variant: 'candidate' as const,
    tokens: 30,
    complexity: 7,
    toolCalls: 9,
  }

  const task: Task = {
    id: 't',
    commits: ['1'],
    oracle: 'docker',
    trials: [trial, candidate, trial, { ...candidate, acceptance: 0 }],
    summary: [
      {
        metric: 'complexity',
        medianSaved: 3,
        medianPercent: 30,
        pairs: 1,
        wins: 1,
        losses: 0,
      },
    ],
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('replayOutcomes', () => {
    it('should charge failures to successful work and guards apparent efficiency wins', () => {
      const result = replayOutcomes(task, 2)
      expect(result.guard).toBe(true)
      expect(result.candidate).toMatchObject({
        accepted: 1,
        pass: 50,
        tools: 18,
        waste: 50,
        tokens: 60,
      })
      expect(result.rows[0]?.status).toBe('Below norm')
      expect(result.rows[1]?.status).toBe('Trade-off')
      expect(result.rows[3]?.status).toBe('Below norm')
      expect(result.rows.at(-1)?.status).toBe('Insufficient data')
      const win = replayOutcomes(
        {
          ...task,
          trials: [trial, candidate, candidate, trial],
          summary: task.summary.map((x) => ({ ...x, pairs: 2, wins: 2 })),
        },
        2,
      )
      expect(win.rows.at(-1)?.status).toBe('Above norm')
      expect(win.rows[0]?.status).toBe('In range')
    })
    it('should not invent successful costs or savings for incomplete or absent evidence', () => {
      const absent = replayOutcomes({ ...task, trials: [] }, 2)
      expect(absent.guard).toBe(false)
      const failure = { ...candidate, toolCalls: 0, acceptance: 0 as const }
      const result = replayOutcomes(
        { ...task, trials: [failure, failure], summary: [] },
        2,
      )
      expect(result.candidate.tools).toBeNull()
      expect(result.candidate.waste).toBeNull()
      expect(result.baseline.pass).toBeNull()
      expect(result.rows.at(-1)?.current).toBeNull()
      const missing = replayOutcomes(
        {
          ...task,
          trials: [trial, { ...candidate, tokens: null }, candidate, trial],
          summary: task.summary.map((x) => ({ ...x, pairs: 4 })),
        },
        2,
      )
      expect(missing.candidate.tokens).toBeNull()
      expect(missing.candidate.coverage).toBe(50)
      expect(missing.rows.at(-1)?.current).toBe(3)
    })
    it('should prevent a forged complexity win and withholds premature acceptance warnings', () => {
      const increased = { ...candidate, complexity: 12 }
      const report = replayOutcomes(
        { ...task, trials: [trial, increased, increased, trial] },
        2,
      )
      expect(report.rows.at(-1)).toMatchObject({
        current: -2,
        status: 'Below norm',
      })
      expect(report.discrepancies).toContain('complexity')
      const tiny = replayOutcomes(
        { ...task, trials: [trial, { ...candidate, acceptance: 0 }] },
        3,
      )
      expect(tiny.guard).toBe(false)
      expect(tiny.rows.every((row) => row.status === 'Insufficient data')).toBe(
        true,
      )
    })
    it('should publish interpretable units and costs including the failed attempt', () => {
      const result = replayOutcomes(task, 2)
      expect(result.candidate).toMatchObject({
        coverage: 100,
        model: 10,
        time: 200,
      })
      expect(result.rows.map((r) => r.unit)).toEqual([
        '%',
        'tokens',
        'calls',
        'calls',
        'ms',
        '%',
        '%',
        'CC',
      ])
      for (const row of result.rows) {
        expect(row.name.length).toBeGreaterThan(3)
        expect(row.action.length).toBeGreaterThan(12)
      }
      expect(result.rows.at(-1)?.paired).toBe(true)
      const partial = replayOutcomes(
        {
          ...task,
          trials: [
            trial,
            candidate,
            trial,
            { ...candidate, tokens: null },
            trial,
            candidate,
          ],
        },
        2,
      )
      expect(partial.candidate.coverage).toBeCloseTo(200 / 3)
      expect(partial.rows[6]?.status).toBe('Below norm')
      expect(
        replayOutcomes(
          { ...task, trials: [trial, candidate, candidate] },
          2,
        ).rows.every((r) => r.status === 'Insufficient data'),
      ).toBe(true)
    })
    it('should separate no successes from no observations and reports legacy Docker evidence', () => {
      const failed = task.trials.map((t) => ({
        ...t,
        acceptance: 0 as const,
        passed: false,
      }))
      const both = replayOutcomes({ ...task, trials: failed }, 2)
      expect(both.noPasses).toBe(true)
      expect(both.rows[0]?.status).toBe('Below norm')
      expect(both.rows[1]?.current).toBeNull()
      expect(both.reportedOnly).toBe(false)
      expect(replayOutcomes({ ...task, trials: [] }, 2).noPasses).toBe(false)
      expect(replayOutcomes(task, 2).reportedOnly).toBe(true)
      expect(
        replayOutcomes({ ...task, oracle: 'exact-reference' }, 2).reportedOnly,
      ).toBe(false)
      expect(
        replayOutcomes(
          {
            ...task,
            trials: [
              { ...trial, passed: true },
              { ...candidate, passed: true },
            ],
          },
          2,
        ).reportedOnly,
      ).toBe(false)
    })
  })
})
