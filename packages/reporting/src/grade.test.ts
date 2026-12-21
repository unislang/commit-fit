/** @file Exercise the same grade contract used by the dashboard and the CLI. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  reportingSchema,
  type Report,
  type Commit,
  type Evidence,
} from '@commit-fit/domain'
import { repositoryGrade } from './grade.js'
import { gradeCsv } from './exports.js'

describe('grade.ts', () => {
  const source = {
    path: 'app.ts',
    role: 'source' as const,
    binary: false,
    added: 2,
    deleted: 1,
    folder: '.',
    area: 'code',
    ranges: [],
    complexity: {
      before: 10,
      after: 9,
      delta: -1,
      functions: [{ name: 'read', before: 10, after: 9, delta: -1 }],
    },
  }

  /**
   * Build a dated source edit with a complete review.
   * @param index - Unique sequence number.
   * @param date - Timestamp of the edit.
   * @returns A synthetic, unrelated source revision.
   */
  function edit(index: number, date = '2026-06-20'): Commit {
    return {
      id: String(index),
      date,
      parents: ['base'],
      author: 'one',
      name: 'A',
      email: '',
      subject: 'edit',
      title: 'edit',
      summary: '',
      scope: '',
      feature: '',
      links: [],
      reviewed: 'full',
      type: 'feat',
      files: [source],
      added: 2,
      deleted: 1,
      findings: [],
    }
  }

  /**
   * Attach executed quality comparisons to one commit.
   * @param c - Linked change.
   * @param after - Measured post-change score.
   * @returns Evidence at the commit timestamp.
   */
  function ci(c: Commit, after = 90): Evidence {
    return {
      commit: c.id,
      kind: 'quality',
      date: c.date + 'T00:00:00Z',
      label: 'Checks',
      source: 'fixture',
      status: 'verified',
      measurements: { coverage: { before: 90, after } },
    }
  }

  /**
   * Make a full scan at a known instant.
   * @param commits - Revisions under observation.
   * @returns A report with accepted measurements.
   */
  function snapshot(commits: Commit[]): Report {
    return {
      repo: 'r',
      generated: '2026-07-01T00:00:00Z',
      head: 'h',
      provider: 'offline',
      commits,
      profiles: [],
      evidence: commits.map((c) => ci(c)),
    }
  }

  const edits = Array.from({ length: 20 }, (_, i) => edit(i))

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('repositoryGrade', () => {
    it.each([
      [54, false],
      [55, true],
      [56, true],
    ] as const)(
      'should honor the inclusive 55 percent floor with %i observations',
      (n, sufficient) => {
        const commits = Array.from({ length: 100 }, (_, i) => edit(i))
        const result = repositoryGrade({
          ...snapshot(commits),
          evidence: commits.slice(0, n).map((c) => ci(c)),
          reporting: reportingSchema.parse({ grading: { minimumShare: 0.55 } }),
        })
        expect(result.current.areas.verification.sufficient).toBe(sufficient)
      },
    )
    it('should report exact boundaries, a conservative overall grade and no double counting', () => {
      for (const [index, letter] of [
        [1, 'A'],
        [2, 'B'],
        [3, 'B'],
        [4, 'C'],
        [6, 'C'],
        [7, 'D'],
      ] as const) {
        const report = snapshot(edits)
        const evidence = edits.map((c, i) => ci(c, i < index ? 80 : 90))
        const result = repositoryGrade({
          ...report,
          evidence: [...evidence, ...evidence],
        })
        expect(result.current.grade).toBe(letter)
        expect(result.current.areas.verification.flagged).toHaveLength(index)
        expect(result.current.areas.security.grade).toBe('Unrated')
        expect(result.current.confidence).toBe('Moderate')
        expect(gradeCsv(result)).toContain('"verification"')
      }
    })
    it('should require sufficient accepted measurements even for a well tested repository', () => {
      const report = snapshot(edits)
      expect(repositoryGrade({ ...report, evidence: [] }).current.grade).toBe(
        'Unrated',
      )
      expect(
        repositoryGrade({
          ...report,
          evidence: edits.slice(0, 9).map((c) => ci(c)),
        }).current.grade,
      ).toBe('Unrated')
      expect(repositoryGrade(snapshot(edits.slice(0, 4))).current.grade).toBe(
        'Unrated',
      )
      expect(
        repositoryGrade({ ...report, generated: 'bad' }).current.grade,
      ).toBe('Unrated')
      expect(
        repositoryGrade({
          ...report,
          reporting: reportingSchema.parse({ qualityStatuses: ['custom'] }),
        }).current.grade,
      ).toBe('Unrated')
    })
    it('should surface new critical incidents on older or merged changes without backdating them', () => {
      const earlier = edit(10, '2026-02-01')
      const merge = { ...edit(20), parents: ['a', 'b'] }
      const report = snapshot([earlier, merge])
      const incident = {
        ...ci(earlier),
        kind: 'incident' as const,
        date: '2026-06-02T01:00:00Z',
        status: 'confirmed-critical',
      }
      const result = repositoryGrade({
        ...report,
        evidence: [
          incident,
          incident,
          {
            ...incident,
            kind: 'security',
            commit: merge.id,
            date: '2026-06-21T00:00:00Z',
          },
        ],
      })
      expect(result.current.critical).toEqual([earlier.id, merge.id])
      expect(result.current.grade).toBe('F')
      expect(result.current.confidence).toBe('Low')
      expect(result.previous.grade).toBe('Unrated')
    })
    it('should leave unknown dates blank on export and preserve unmeasured IDs for follow-up', () => {
      const report = snapshot(edits)
      const unknown = repositoryGrade({ ...report, generated: 'invalid' })
      expect(gradeCsv(unknown)).toContain('1,"current",,,"Unrated"')
      const offline = repositoryGrade({
        ...report,
        evidence: [],
        commits: [...edits, edit(1)],
      })
      expect(offline.current.areas.verification.unmeasured).toEqual(
        edits.map((c) => c.id),
      )
      expect(offline.current.areas.verification.rate).toBeNull()
      expect(offline.current.areas.verification.possible).toBe(20)
    })
    it('should reserve F for explicit critical events and preserve their revision even with no other evidence', () => {
      const c = edit(1)
      const critical = {
        ...ci(c),
        kind: 'security' as const,
        status: 'confirmed-critical',
      }
      const report = snapshot([c])
      const result = repositoryGrade({
        ...report,
        evidence: [critical, critical],
      })
      expect(result.current.grade).toBe('F')
      expect(result.current.critical).toEqual(['1'])
      expect(result.current.areas.security.grade).toBe('F')
      for (const event of [
        { ...critical, date: '2026-08-01' },
        { ...critical, commit: 'other' },
        { ...critical, status: 'warning' },
      ]) {
        expect(
          repositoryGrade({ ...report, evidence: [event] }).current.grade,
        ).toBe('Unrated')
      }
    })
    it('should compare like windows without leaking evidence from the future or counting baseline history', () => {
      const previous = edits.map((_, i) => edit(50 + i, '2026-03-01'))
      const report = snapshot([...edits, ...previous])
      const result = repositoryGrade({
        ...report,
        evidence: [
          ...(report.evidence ?? []),
          ...previous.slice(0, 4).map((c) => ci(c, 70)),
          ...previous.map((c) => ({ ...ci(c, 50), date: '2026-06-10' })),
        ],
      })
      expect(result.previous.grade).toBe('C')
      expect(result.current.grade).toBe('A')
      expect(result.movement).toBe('Improved')
      const c = edit(300)
      const other = snapshot([
        { ...c, parents: [] },
        { ...edit(301), baseline: { findings: [] } },
        { ...edit(302), parents: ['a', 'b'] },
        { ...edit(303), diffUnavailable: 'shallow' },
        edit(304, 'invalid'),
        edit(305, '2026-08-01'),
      ])
      expect(repositoryGrade(other).current.changes).toBe(0)
    })
    it('should rate agreement across all five areas and respect limited scans, custom thresholds and changed scope', () => {
      const full = [
        ...edits,
        ...edits.map((_, i) => edit(i + 100, '2026-03-01')),
      ].map((c) => ({
        ...c,
        tags: ['API contract'],
        files: [source, { ...source, role: 'docs' as const }],
      }))
      const report = snapshot(full)
      const evidence = full.flatMap((c) => [
        ci(c),
        { ...ci(c), kind: 'security' as const, status: 'passed' },
      ])
      const complete = { ...report, evidence }
      const rating = repositoryGrade(complete)
      expect(rating.current.confidence).toBe('High')
      expect(rating.movement).toBe('Steady')
      const change = edits.map((c, i) => ci(c, i < 4 ? 80 : 90))
      const partial = { ...complete, evidence: [...change, ...evidence] }
      expect(repositoryGrade(partial).movement).toBe('Declined')
      expect(
        repositoryGrade({
          ...partial,
          reporting: reportingSchema.parse({
            grading: { maximumRates: [20, 25, 50] },
          }),
        }).current.grade,
      ).toBe('A')
      expect(
        repositoryGrade({
          ...report,
          evidence: [
            ...change,
            ...evidence.filter((e) => e.date.startsWith('2026-03')),
          ],
        }).movement,
      ).toBe('No comparison')
      expect(
        repositoryGrade({
          ...complete,
          activity: {
            limited: true,
            windowDays: 30,
            latestAt: null,
            daysSince: null,
            recent: 0,
            previous: 0,
            excluded: 0,
          },
        }).current.grade,
      ).toBe('Unrated')
    })
  })
})
