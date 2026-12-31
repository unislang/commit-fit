/** @file Test monthly activity grouping. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { activityMap, associations, totals } from './activity-map.js'
import { analyze } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'

describe('activity-map.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('activityMap', () => {
    it('should deduplicate within each group and respect measures and linked records', () => {
      const base = analyze({
        id: 'one',
        subject: 'feat: work',
        name: 'Alex',
        email: 'a',
        date: '2025-02-02',
        parents: [],
        message: '',
        files: [],
        diff: '',
      })
      const rows = [
        {
          ...base,
          added: 2,
          deleted: 3,
          tags: ['x', 'x'],
          findings: [{ rule: 'a', severity: 'medium' as const, detail: '' }],
        },
        {
          ...base,
          id: 'two',
          date: '2025-01-01',
          type: 'fix' as const,
          tags: ['y'],
        },
      ]
      const e = {
        commit: 'one',
        kind: 'incident' as const,
        source: 's',
        label: 'a',
        status: '',
        date: '',
      }
      const task = {
        id: 'task',
        commits: ['one'],
        oracle: 'docker' as const,
        trials: [],
        summary: [],
      }
      const labels = associations({
        repo: 'x',
        head: 'h',
        generated: '',
        provider: '',
        profiles: [],
        commits: rows,
        evidence: [e, e],
        experiments: [
          {
            pr: 'pr',
            head: '',
            base: '',
            provider: '',
            model: '',
            generated: '',
            baselineHash: '',
            candidateHash: '',
            results: [task, task],
          },
        ],
      })
      /**
       * Build a grouped activity fixture.
       * @param g - Grouping label.
       * @param m - Measure label.
       * @returns Ranked activity cells.
       */
      const map = (g: string, m = 'Commits') => activityMap(rows, g, m, labels)
      expect(map('Tag', 'Lines changed').ranked.map((g) => g.total)).toEqual([
        5, 0,
      ])
      expect(map('Tag').months).toEqual(['2025-01', '2025-02'])
      expect(
        map('Finding', 'Flagged commits').ranked.map((g) => g.label),
      ).toEqual(['a'])
      expect(
        map('Author', 'Corrective commits').ranked.map((g) => g.rows.length),
      ).toEqual([1])
      for (const g of ['Evidence', 'Replay task'])
        expect(map(g).ranked.map((group) => group.total)).toEqual([1])
      expect(totals(rows)).toEqual([2, 1, 5, 1])
    })
    it('should attribute churn only to the selected files and preserve that scope when drilling down', () => {
      const commit = analyze({
        id: 'import',
        subject: 'feat: import',
        name: 'Alex',
        email: 'a',
        date: '2025-02-02',
        parents: [],
        message: '',
        diff: '',
        files: [
          { path: '.github/ci.yml', added: 25, deleted: 0, binary: false },
          { path: 'packages/a.ts', added: 30, deleted: 2, binary: false },
          { path: 'packages/b.ts', added: 7, deleted: 1, binary: false },
          { path: 'assets/icon.png', added: 0, deleted: 0, binary: true },
        ],
      })
      commit.files = commit.files.map((file) =>
        file.path.endsWith('.ts')
          ? { ...file, project: 'lib', language: 'TypeScript' }
          : file,
      )
      const labels = associations({
        repo: 'example',
        head: commit.id,
        generated: '',
        provider: 'offline',
        profiles: [],
        commits: [commit],
      })
      /**
       * Project the selected change into line totals by dimension.
       * @param group - Requested activity dimension.
       * @param rows - Optional previous selection.
       * @returns Ranked rows for this measure.
       */
      const aggregate = (group: string, rows = [commit]) =>
        activityMap(rows, group, 'Lines changed', labels).ranked
      const direct = {
        rule: 'one',
        detail: 'x',
        severity: 'medium' as const,
        location: { path: 'packages/b.ts', basis: 'measurement' as const },
      }
      const flagged = { ...commit, findings: [...commit.findings, direct] }
      expect(
        activityMap([flagged], 'File', 'Flagged commits', labels).ranked.map(
          (x) => x.label,
        ),
      ).toEqual(['packages/b.ts'])
      expect(
        activityMap([commit], 'Folder', 'Flagged commits', labels).ranked,
      ).toEqual([])
      const folders = aggregate('Folder')
      expect(folders.map((g) => [g.label, g.total])).toEqual([
        ['packages', 40],
        ['.github', 25],
        ['assets', 0],
      ])
      const [top] = folders
      assertFixture(top)
      const selection = top.rows
      const [again] = aggregate('Folder', selection)
      assertFixture(again)
      expect(again.rows[0]).toBe(selection[0])
      expect(totals(selection)).toEqual([1, 1, 40, 1])
      expect(aggregate('File', selection).map((g) => g.total)).toEqual([32, 8])
      expect(aggregate('Author', selection).map((g) => g.total)).toEqual([40])
      expect(aggregate('Project').map((g) => [g.label, g.total])).toEqual([
        ['lib', 40],
        ['.', 25],
      ])
      expect(aggregate('Language').map((g) => g.total)).toEqual([40])
      expect(aggregate('Author').map((g) => g.total)).toEqual([65])
      expect(commit.files).toHaveLength(4)
    })
  })
})
