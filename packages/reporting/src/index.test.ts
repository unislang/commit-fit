/** @file Test role-based insight calculations. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { insights } from './index.js'
import { defaults, type Commit, type Report } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

describe('index.ts', () => {
  /**
   * Read the leading entry of a list that the scenario expects to be populated.
   * @param items - Ranked entries.
   * @returns The first entry.
   * @throws If the list is empty.
   */
  function first<T>(items: readonly T[]): T {
    const [item] = items
    assertFixture(item !== undefined, 'Expected at least one entry')
    return item
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('insights', () => {
    it('should use the selected non-merge history for role evidence', () => {
      const c: Commit = {
        id: 'a',
        subject: '',
        date: '2026-01',
        parents: [],
        title: 'a',
        email: '',
        feature: 'Checkout',
        type: 'fix',
        tags: ['CI', 'Tests', 'Tests'],
        author: 'Alex',
        scope: '',
        name: 'Alex',
        reviewed: 'rules',
        added: 5,
        deleted: 2,
        summary: '',
        links: [],
        files: [
          {
            path: 'a',
            folder: '.',
            area: 'src',
            added: 5,
            deleted: 2,
            binary: false,
            ranges: [],
            complexity: {
              before: 2,
              after: 10,
              delta: 8,
              functions: [{ name: 'f', before: 2, after: 10, delta: 8 }],
            },
          },
        ],
        findings: [
          { rule: 'Disabled checks', severity: 'medium', detail: 'x' },
        ],
      }
      const report: Report = {
        head: 'a',
        provider: 'demo',
        generated: 'today',
        repo: 'x',
        profiles: [],
        commits: [],
      }
      expect(insights(report).paths).toBe(0)
      report.commits = [
        c,
        {
          ...c,
          id: 'b',
          parents: ['a'],
          tags: ['Code'],
          type: 'feat',
          feature: 'Other',
          date: '2026-02',
          findings: [{ rule: 'Review', detail: 'x', severity: 'high' }],
        },
        { ...c, id: 'c', parents: ['b'], files: [], findings: [] },
        { ...c, id: 'd', parents: ['a', 'c'] },
      ]
      report.reporting = { ...defaults.reporting, frequentChanges: 2 }
      report.profiles = [
        {
          author: 'a',
          name: 'Alex',
          review: false,
          signals: [{ id: 'a', source: 'b', date: '2026-02', kind: 'fix' }],
          count: 3,
          churn: 6,
          patterns: {},
        },
      ]
      report.evidence = [
        {
          source: 'CI',
          commit: 'a',
          label: 'Release',
          kind: 'release',
          date: '2026-01-02',
          status: 'done',
        },
      ]
      report.revisions = [{ name: 'v1', commit: 'a' }]
      report.experiments = [
        {
          pr: 'Demo',
          head: 'a',
          base: 'x',
          provider: 'demo',
          model: 'demo',
          generated: 'now',
          baselineHash: 'a',
          candidateHash: 'b',
          results: [
            {
              id: 'q',
              commits: ['a'],
              oracle: 'docker',
              trials: [],
              summary: [],
            },
          ],
        },
      ]
      const manyWarnings = insights(report, [
        {
          ...c,
          findings: Array.from({ length: 2000 }, () => c.findings).flat(),
        },
      ])
      expect(manyWarnings.panels.priority[0]).toMatchObject({
        value: 2000,
        detail: 'a · Disabled checks',
      })
      const result = insights(report)
      expect(result.nonMerge).toBe(3)
      expect(first(result.panels.matrix).value).toBe(1)
      expect(first(result.panels.matrix).pathExamples).toEqual(['a'])
      expect(first(result.panels.priority).ids).toEqual(['b'])
      expect(first(result.panels.ownership).value).toBe(2)
      expect(first(result.panels.complexity).value).toBe(8)
      expect(result.panels.security).toHaveLength(2)
      expect(first(result.panels.activity).label).toBe('2026-02')
      expect(result.panels.releases).toHaveLength(2)
      expect(result.panels.experiments).toHaveLength(1)
      expect(insights(report, []).experiments).toEqual([])
      const [file] = c.files
      assertFixture(file, 'missing file')
      const wide = {
        ...c,
        files: ['a', 'b', 'c', 'd', 'e'].map((path) => ({ ...file, path })),
      }
      const extra = insights(report, [wide, wide])
      expect(extra.hubs).toHaveLength(5)
      expect(first(first(extra.hubs).edges).count).toBe(2)
      expect(first(extra.panels.entropy).value).toBe(100)
      expect(first(extra.panels.coupling).value).toBe(2)
    })
  })
})
