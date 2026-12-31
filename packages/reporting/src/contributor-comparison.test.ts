/** @file Ensure contributor ordering respects identity, selected evidence, exposure and small samples. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { defaults, type Commit, type Report } from '@commit-fit/domain'
import {
  compareContributors,
  contributorQuery,
  comparisonNote,
} from './contributor-comparison.js'
import { measures } from './contributor-evidence.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('contributor-comparison.ts', () => {
  const file = {
    path: 'api.ts',
    folder: '.',
    area: 'Core',
    role: 'source' as const,
    added: 3,
    deleted: 0,
    binary: false,
    ranges: [],
  }

  /**
   * Create dated changes with additions to a subset of tests.
   * @param author - Stable identity independent of display name.
   * @param count - Number of code changes.
   * @param hits - Number also adding tests.
   * @returns Synthetic selected history.
   */
  function group(author: string, count: number, hits: number): Commit[] {
    return Array.from({ length: count }, (_, index) => ({
      id: author + String(index),
      author,
      name: 'Same',
      parents: ['parent'],
      date: '2025-01-01',
      type: 'feat',
      subject: '',
      title: '',
      email: '',
      scope: '',
      feature: '',
      summary: '',
      links: [],
      findings: [],
      reviewed: 'rules',
      added: 3,
      deleted: 0,
      files:
        index < hits
          ? [file, { ...file, role: 'test', path: 'spec.ts' }]
          : [file],
    }))
  }

  const rows = [
    ...group('beta', 10, 6),
    ...group('ada', 5, 3),
    ...group('low', 8, 1),
    ...group('tiny', 1, 1),
    ...group('few', 2, 1),
  ]

  const report: Report = {
    repo: 'local',
    generated: '',
    provider: 'none',
    head: 'low7',
    commits: rows,
    profiles: [],
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('contributorQuery', () => {
    it('should reuse full-revision evidence across independent filtered projections', () => {
      const query = contributorQuery(report)
      const selected = rows
        .slice(0, 3)
        .map((row) => ({ ...row, files: [file] }))
      expect(query(selected, 'tests').rows[0]).toMatchObject({
        rates: { tests: { hits: 3, eligible: 3 } },
      })
      expect(query(selected, 'docs').rows[0]).toMatchObject({
        rates: { docs: { hits: 0, eligible: 3 } },
      })
      expect(query(group('external', 1, 0), 'docs').rows[0]).toMatchObject({
        author: 'external',
      })
      expect(query([], 'docs').rows).toEqual([])
    })
  })

  describe('compareContributors', () => {
    it('should order proportions with shared ranks, hold out small groups and preserve input', () => {
      const prior = structuredClone(report)
      const result = compareContributors(report, rows, 'tests')
      expect(result.rows.map((r) => [r.author, r.rank])).toEqual([
        ['ada', 1],
        ['beta', 1],
        ['low', 3],
        ['few', null],
        ['tiny', null],
      ])
      const [top] = result.rows
      assertFixture(top)
      expect(top.rates.tests).toEqual({ hits: 3, eligible: 5 })
      expect(top.examples).toHaveLength(5)
      expect(comparisonNote(result)).toContain('Highest rate')
      expect(report).toEqual(prior)
      for (const key of measures) {
        const subset = compareContributors(report, rows.slice(0, 15), key)
        expect(comparisonNote(subset)).toContain('No rank')
        expect(subset.rows.every((r) => r.rank === null)).toBe(true)
      }
    })
    it('should filter ineligible revisions and distinguish unclassified legacy files', () => {
      const [base] = rows
      assertFixture(base)
      const settings = {
        ...defaults.reporting,
        contributors: {
          minimumChanges: 2,
          followupDays: 10,
          excludeAuthors: ['BETA'],
        },
      }
      const { role, ...legacy } = file
      expect(role).toBe('source')
      const selected = [
        base,
        { ...base, author: '' },
        { ...base, coauthored: true },
        { ...base, parents: [] },
        { ...base, parents: ['a', 'b'] },
        { ...base, diffUnavailable: 'shallow' as const },
        { ...base, baseline: { findings: [] } },
        { ...base, author: 'old', files: [legacy] },
        ...group('tiny', 2, 1),
      ]
      const result = compareContributors(
        { ...report, reporting: settings },
        selected,
        'docs',
      )
      expect(result.skipped).toEqual({
        excluded: 2,
        shared: 1,
        unavailable: 4,
        legacy: 1,
      })
      expect(result.qualified).toBe(1)
      expect(result.rows[0]).toMatchObject({ rank: null })
      expect(comparisonNote(result)).toContain('Rescan')
      expect(compareContributors(report, [], 'gains').rows).toEqual([])
    })
  })
})
