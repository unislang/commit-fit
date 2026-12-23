/** @file Ensure selected projections match full exports and retain at most one immutable selection. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import fc from 'fast-check'
import { roleQuery, insights } from './query.js'
import { views } from './views.js'
import { defaults, type Report, type Commit } from '@commit-fit/domain'

describe('query.ts', () => {
  const commit: Commit = {
    id: 'a',
    name: 'Alex',
    author: 'a',
    email: '',
    date: '2026-02',
    parents: [],
    title: 'a',
    subject: '',
    type: 'feat',
    scope: '',
    summary: '',
    feature: 'x',
    reviewed: 'rules',
    links: [],
    added: 1,
    deleted: 0,
    files: [],
    findings: [],
  }

  const report: Report = {
    repo: 'r',
    head: 'b',
    provider: 'local',
    generated: 'today',
    commits: [commit, { ...commit, id: 'b', parents: ['a'] }],
    profiles: [],
  }

  /**
   * Build an individual file as input to the co-change property.
   * @param n - Generated path identifier.
   * @returns File evidence for one added line.
   */
  function sampleFile(n: number) {
    return {
      path: 'file' + String(n),
      area: 'a',
      folder: '.',
      binary: false,
      added: 1,
      deleted: 0,
      ranges: [],
    }
  }
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('roleQuery', () => {
    it('should derive all default role projections incrementally without leaking unrequested panels', () => {
      const query = roleQuery(report)
      const full = insights(report)
      for (const view of views) {
        const result = query(report.commits.slice(), view)
        expect(Object.keys(result.panels)).toEqual(view.panels)
        for (const panel of view.panels)
          expect(result.panels[panel]).toEqual(full.panels[panel])
        expect(structuredClone(result)).toEqual(result)
      }
      const custom = {
        name: 'custom',
        description: 'Focus',
        panels: ['work' as const],
      }
      const rows = report.commits.slice()
      const first = query(rows, custom)
      expect(first.paths).toBeNull()
      expect(first.panels.work).toBe(query(rows.slice(), custom).panels.work)
      rows.reverse()
      expect(first.panels.work).not.toBe(query(rows, custom).panels.work)
      expect(query([], custom).panels.work).toEqual([])
      expect(query(report.commits, custom).panels.work).not.toBe(
        first.panels.work,
      )
    })
    it('should count only qualifying co-change batches', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.uniqueArray(fc.integer({ min: 0, max: 9 }), { maxLength: 10 }),
            { maxLength: 20 },
          ),
          fc.integer({ min: 2, max: 8 }),
          (sets, cap) => {
            const commits = sets.map((paths, i) => ({
              ...commit,
              id: String(i),
              files: paths.map(sampleFile),
            }))
            const result = roleQuery({
              ...report,
              commits,
              reporting: {
                ...defaults.reporting,
                cochangeMaxFiles: cap,
                cochangeMinimum: 1,
              },
            })(commits, {
              name: 'Pairs',
              description: 'Pairs',
              panels: ['coupling'],
            })
            const sizes = sets.map((paths) => paths.length)
            expect(result.skipped).toBe(sizes.filter((n) => n > cap).length)
            expect(
              result.panels.coupling?.reduce((n, p) => n + p.value, 0),
            ).toBe(
              sizes
                .filter((n) => n <= cap)
                .reduce((n, k) => n + (k * (k - 1)) / 2, 0),
            )
            for (const pair of result.panels.coupling ?? [])
              expect(pair.label < pair.detail.slice(5)).toBe(true)
          },
        ),
        { seed: 710, numRuns: 50 },
      )
    })
  })
})
