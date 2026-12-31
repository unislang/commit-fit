/** @file Test view configuration contracts. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  reportingSchema,
  experimentSchema,
  evidenceSchema,
} from './reporting.schema.js'

describe('reporting.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reportingSchema.parse', () => {
    it('should validate thresholds, report layouts and typed external evidence', () => {
      expect(reportingSchema.parse({}).entropyShare).toBe(0.8)
      expect(
        reportingSchema.safeParse({ cochangeMaxFiles: 5000 }).success,
      ).toBe(false)
      expect(
        reportingSchema.safeParse({
          views: [
            { name: 'Ops', description: 'Review changes', panels: ['matrix'] },
          ],
        }).success,
      ).toBe(true)
      expect(
        evidenceSchema.safeParse([{ kind: 'task', commit: 'x' }]).success,
      ).toBe(false)
      expect(experimentSchema.safeParse({ results: [] }).success).toBe(false)
    })
    it('should bound observation periods and the evidence required to compare contributors', () => {
      expect(reportingSchema.parse({ contributors: {} }).contributors).toEqual({
        minimumChanges: 5,
        followupDays: 30,
        excludeAuthors: [],
      })
      for (const contributors of [
        { minimumChanges: 1 },
        { followupDays: 0 },
        { excludeAuthors: ['  '] },
      ])
        expect(reportingSchema.safeParse({ contributors }).success).toBe(false)
    })
  })

  describe('reportingSchema.safeParse', () => {
    it('should bound historical comparisons and keep missing trials distinct from zero cost', () => {
      expect(
        reportingSchema.parse({ outcomes: { artifactPaths: ['dist/site'] } })
          .outcomes,
      ).toEqual({
        window: 30,
        minimumHistory: 5,
        minimumTrials: 3,
        artifactPaths: ['dist/site'],
      })
      expect(
        reportingSchema.safeParse({
          outcomes: { minimumHistory: 10, window: 8 },
        }).success,
      ).toBe(false)
      expect(
        reportingSchema.safeParse({ outcomes: { minimumTrials: 1 } }).success,
      ).toBe(false)
    })
    it('should reject incompatible grade versions, unordered limits and missing evidence floors', () => {
      for (const grading of [
        { version: 2 },
        { maximumRates: [15, 5, 30] },
        { maximumRates: [0, 1, 100] },
        { minimumChanges: 0 },
        { minimumShare: 0 },
        { windowDays: 3661 },
        { unknown: true },
      ]) {
        expect(reportingSchema.safeParse({ grading }).success).toBe(false)
      }
      expect(reportingSchema.parse({ grading: {} }).grading?.windowDays).toBe(
        90,
      )
    })
  })

  describe('evidenceSchema.parse', () => {
    it('should accept typed CI evidence without inferring missing counters', () => {
      const data = {
        commit: 'abc',
        kind: 'quality',
        label: 'Quality',
        date: '2026-03-03T00:00:00Z',
        source: 'CI',
        status: 'ok',
        measurements: { singleUseAbstractions: { before: 3, after: 4 } },
      }
      expect(evidenceSchema.parse([data])).toEqual([data])
      expect(
        evidenceSchema.safeParse([
          { ...data, measurements: { unrecognized: 1 } },
        ]).success,
      ).toBe(false)
    })
  })

  describe('experimentSchema.safeParse', () => {
    it('should reject impossible accepted trials and preserve safe oracle provenance', () => {
      const record = {
        variant: 'baseline',
        completed: true,
        passed: true,
        changed: true,
        acceptance: 1,
        tokens: 100,
        elapsedMs: 1,
        complexity: null,
        referenceMatch: 1,
        tools: {},
        failures: [],
        modelCalls: 1,
        toolCalls: 0,
        edits: ['private'],
      }
      const task = {
        id: 'T',
        promptHash: 'prompt',
        checkHash: 'test',
        commits: ['a'],
        oracle: 'exact-reference',
        summary: [],
      }
      const report = {
        pr: 'P',
        head: 'a',
        base: 'b',
        provider: 'fixture',
        model: 'fixture',
        generated: 'today',
        baselineHash: 'a',
        candidateHash: 'b',
      }
      /**
       * Import a single paired round.
       * @param changes - Candidate overrides.
       * @param oracle - Selected acceptance check.
       * @returns Parsed experiment or validation error.
       */
      const parse = (
        changes: Record<string, unknown>,
        oracle = 'exact-reference',
      ) =>
        experimentSchema.safeParse({
          ...report,
          results: [
            {
              ...task,
              oracle,
              trials: [record, { ...record, variant: 'candidate', ...changes }],
            },
          ],
        })
      expect(
        ['completed', 'changed', 'passed'].map(
          (field) => parse({ [field]: false }, 'docker').success,
        ),
      ).toEqual([false, false, false])
      expect(parse({ referenceMatch: 0 }).success).toBe(false)
      expect(parse({ referenceMatch: 0, passed: undefined }).success).toBe(
        false,
      )
      expect(parse({ acceptance: 0 }).success).toBe(false)
      expect(parse({ acceptance: 0, completed: false }).success).toBe(true)
      expect(
        parse({ acceptance: 0, passed: undefined }, 'docker').success,
      ).toBe(true)
      expect(parse({ acceptance: 0, passed: undefined }).success).toBe(false)
      expect(
        parse({ referenceMatch: 0, acceptance: 0, passed: false }).success,
      ).toBe(true)
      expect(
        parse({ referenceMatch: 0, acceptance: 0, passed: true }).success,
      ).toBe(false)
      const valid = parse({ referenceMatch: 0 }, 'docker')
      expect(valid).toMatchObject({
        data: {
          results: [
            {
              promptHash: 'prompt',
              checkHash: 'test',
              trials: [
                { variant: 'baseline' },
                { completed: true, changed: true, passed: true },
              ],
            },
          ],
        },
      })
      expect(JSON.stringify(valid.data)).not.toContain('private')
    })
  })
})
