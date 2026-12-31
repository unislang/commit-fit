/** @file Verify that contributor outcomes distinguish absent data, mixed directions and observation windows. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  contributorDefaults,
  defaults,
  type Commit,
  type Report,
} from '@commit-fit/domain'
import {
  complexityThreshold,
  contributorEvidence,
  contributorPolicy,
} from './contributor-evidence.js'

describe('contributor-evidence.ts', () => {
  const source = {
    role: 'source' as const,
    path: 'a.ts',
    folder: '.',
    area: 'Service',
    added: 1,
    deleted: 0,
    binary: false,
    ranges: [],
  }

  const a: Commit = {
    id: 'a',
    date: '2025-01-01',
    parents: ['base'],
    name: 'Ada',
    author: 'ada',
    email: '',
    subject: '',
    type: 'feat',
    title: '',
    scope: '',
    feature: '',
    summary: '',
    links: [],
    findings: [],
    files: [source],
    reviewed: 'rules',
    added: 1,
    deleted: 0,
  }

  const head = { ...a, id: 'b', committedAt: '2025-02-01' }

  const report: Report = {
    commits: [a, head],
    repo: 'fixture',
    generated: '',
    head: 'b',
    provider: 'local',
    profiles: [],
  }

  /**
   * Read the follow-up outcome observed for the first fixture revision.
   * @param read - Evidence reader prepared for one report.
   * @returns Whether a correction matched, or undefined when the revision is censored.
   */
  function matched(read: ReturnType<typeof contributorEvidence>) {
    return read(a).observed.followups?.match
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('contributorPolicy', () => {
    it('should prefer the configured contributor policy over defaults', () => {
      const contributors = {
        minimumChanges: 2,
        followupDays: 10,
        excludeAuthors: ['ada'],
      }
      const reporting = { ...defaults.reporting, contributors }
      expect(contributorPolicy({ ...report, reporting })).toBe(contributors)
      expect(contributorPolicy(report)).toBe(contributorDefaults)
    })
  })

  describe('complexityThreshold', () => {
    it('should prefer the configured complexity threshold over the default', () => {
      const reporting = { ...defaults.reporting, functionComplexity: 7 }
      expect(complexityThreshold({ ...report, reporting })).toBe(7)
      expect(complexityThreshold(report)).toBe(
        defaults.reporting.functionComplexity,
      )
    })
  })

  describe('contributorEvidence', () => {
    it('should count added test and documentation lines independent of area labels and standalone work', () => {
      const evaluate = contributorEvidence(report)
      const tests = { ...source, role: 'test' as const, path: 'a.test.ts' }
      const docs = { ...source, role: 'docs' as const, path: 'notes' }
      const changed = { ...a, files: [source, tests, docs] }
      expect(evaluate(changed).observed).toMatchObject({
        tests: { match: true, detail: tests.path },
        docs: { match: true, detail: 'notes' },
      })
      expect(
        evaluate({
          ...a,
          files: [source, { ...tests, added: 0 }, { ...docs, binary: true }],
        }).observed,
      ).toMatchObject({ tests: { match: false }, docs: { match: false } })
      expect(
        evaluate({ ...a, files: [tests, docs, { ...source, binary: true }] }),
      ).toEqual({ test: true, docs: true, observed: {} })
      expect(
        evaluate({ ...a, files: [{ ...source, added: 0 }] }).observed.tests,
      ).toBeUndefined()
    })
    it('should follow original IDs, include day 30 and censor missing, inverted and immature dates', () => {
      const signal = {
        id: 'a',
        source: 'b',
        kind: 'revert' as const,
        date: '2029-04-10',
      }
      const profiles = [
        {
          author: 'ada',
          name: 'Ada',
          count: 1,
          churn: 10,
          patterns: {},
          review: false,
          signals: [signal],
        },
      ]
      const last = { ...head, id: 'end', committedAt: '2025-03-02' }
      for (const [date, expected] of [
        ['2025-01-31', true],
        ['2025-02-01', false],
        ['2024-12-30', undefined],
        ['2026-01-01', undefined],
        ['invalid', undefined],
      ] as const) {
        const read = contributorEvidence({
          ...report,
          head: 'end',
          profiles,
          commits: [a, { ...head, committedAt: date }, last],
        })
        expect(matched(read)).toBe(expected)
        expect(read(last).observed.followups).toBeUndefined()
      }
      for (const commits of [
        [a, last],
        [head, last],
        [a, head],
      ]) {
        const read = contributorEvidence({
          ...report,
          head: 'end',
          profiles,
          commits,
        })
        expect(read(a).observed.followups).toBeUndefined()
      }
      expect(matched(contributorEvidence(report))).toBe(false)
    })
    it('should keep both directions on mixed changes and ignore anonymous, trivial, new and removed functions', () => {
      const evaluate = contributorEvidence({
        ...report,
        reporting: { ...defaults.reporting, functionComplexity: 12 },
      })
      /**
       * Observe synthetic before/after scores in one file.
       * @param values - Named function measurements.
       * @returns Signals for that change.
       */
      function score(...values: [string, number, number][]) {
        const functions = values.map(([name, before, after]) => ({
          name,
          before,
          after,
          delta: after - before,
        }))
        return evaluate({
          ...a,
          files: [
            {
              ...source,
              complexity: { before: 10, after: 10, delta: 0, functions },
            },
          ],
        }).observed
      }
      expect(
        score(
          ['added', 0, 15],
          ['removed', 15, 0],
          ['(anonymous)', 20, 30],
          ['tiny', 9, 11],
          ['unchanged', 12, 12],
        ).growth,
      ).toBeUndefined()
      expect(score(['parse', 12, 6], ['other', 13, 6])).toMatchObject({
        simpler: { match: true },
        growth: { match: false },
      })
      expect(score(['parse', 4, 12], ['other', 11, 20])).toMatchObject({
        simpler: { match: false },
        growth: { match: true },
      })
      expect(score(['left', 15, 6], ['right', 4, 13])).toMatchObject({
        simpler: { match: true, detail: 'a.ts · left 15 → 6' },
        growth: { match: true, detail: 'a.ts · right 4 → 13' },
      })
    })
    it('should accept configured CI measurements once per revision and preserve conflicting observations', () => {
      const event = {
        commit: 'a',
        date: '2025-02-01',
        source: 'CI',
        label: 'suite',
        status: 'VERIFIED',
        kind: 'quality' as const,
        measurements: { coverage: { before: 70, after: 80 } },
      }
      const evidence = [
        event,
        event,
        {
          ...event,
          measurements: { mutationScore: { before: 45, after: 41 } },
        },
        { ...event, measurements: undefined },
        { ...event, kind: 'review' as const },
      ]
      const mixed = contributorEvidence({ ...report, evidence })(a).observed
      expect(mixed.gains?.match).toBe(true)
      expect(mixed.losses).toEqual({
        match: true,
        detail: 'CI · coverage 70 → 80 · CI · mutationScore 45 → 41',
      })
      const custom = {
        ...report,
        evidence,
        reporting: { ...defaults.reporting, qualityStatuses: ['audited'] },
      }
      expect(contributorEvidence(custom)(a).observed.gains).toBeUndefined()
      expect(
        contributorEvidence({
          ...custom,
          evidence: [
            {
              ...event,
              status: 'audited',
              measurements: { verifiedBehaviors: { before: 3, after: 3 } },
            },
          ],
        })(a).observed,
      ).toMatchObject({ gains: { match: false }, losses: { match: false } })
    })
  })
})
