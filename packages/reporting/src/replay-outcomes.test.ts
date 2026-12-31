/** @file Verify paired guidance comparisons count failed costs and suppress misleading gains. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import type { TaskResult } from '@commit-fit/domain'
import { replayOutcomes } from './replay-outcomes.js'

describe('replay-outcomes.ts', () => {
  type Task = TaskResult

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

  /**
   * List the status of every assessed row in display order.
   * @param result - Assessment of one replay task.
   * @returns Row statuses.
   */
  function statuses(result: ReturnType<typeof replayOutcomes>) {
    return result.rows.map((row) => row.status)
  }

  /**
   * List the candidate reading of every assessed row in display order.
   * @param result - Assessment of one replay task.
   * @returns Current values, null when unavailable.
   */
  function currents(result: ReturnType<typeof replayOutcomes>) {
    return result.rows.map((row) => row.current)
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('replayOutcomes', () => {
    it('should charge failures to successful work and guard apparent efficiency wins', () => {
      const result = replayOutcomes(task, 2)
      expect(result.guard).toBe(true)
      expect(result.candidate).toMatchObject({
        accepted: 1,
        pass: 50,
        tools: 18,
        waste: 50,
        tokens: 60,
      })
      expect(statuses(result)[0]).toBe('Below norm')
      expect(statuses(result)[1]).toBe('Trade-off')
      expect(statuses(result)[3]).toBe('Below norm')
      expect(statuses(result).at(-1)).toBe('Insufficient data')
      const win = replayOutcomes(
        {
          ...task,
          trials: [trial, candidate, candidate, trial],
          summary: task.summary.map((x) => ({ ...x, pairs: 2, wins: 2 })),
        },
        2,
      )
      expect(statuses(win).at(-1)).toBe('Above norm')
      expect(statuses(win)[0]).toBe('In range')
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
      expect(currents(result).at(-1)).toBeNull()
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
      expect(currents(missing).at(-1)).toBe(3)
    })
    it('should prevent a forged complexity win and withhold premature acceptance warnings', () => {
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
      expect(result.rows.filter((row) => row.name.length <= 3)).toEqual([])
      expect(result.rows.filter((row) => row.action.length <= 12)).toEqual([])
      expect(result.rows.map((r) => r.paired).at(-1)).toBe(true)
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
      expect(statuses(partial)[6]).toBe('Below norm')
      expect(
        replayOutcomes(
          { ...task, trials: [trial, candidate, candidate] },
          2,
        ).rows.every((r) => r.status === 'Insufficient data'),
      ).toBe(true)
    })
    it('should separate no successes from no observations and report legacy Docker evidence', () => {
      const failed = task.trials.map((t) => ({
        ...t,
        acceptance: 0 as const,
        passed: false,
      }))
      const both = replayOutcomes({ ...task, trials: failed }, 2)
      expect(both.noPasses).toBe(true)
      expect(statuses(both)[0]).toBe('Below norm')
      expect(currents(both)[1]).toBeNull()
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
