/** @file Test replaying file size and complexity through history. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangedFile, Commit } from '@commit-fit/domain'
import {
  codebaseAt,
  codebaseHistory,
  codebaseTotals,
  filesAt,
  pathTrajectory,
  timeScale,
} from './codebase.js'

describe('codebase.ts', () => {
  /**
   * Describe one changed path with optional measured complexity.
   * @param path - Repository-relative path.
   * @param lines - Added and deleted line counts.
   * @param complexity - Complexity before and after, when measured.
   * @returns Changed file fixture.
   */
  const file = (
    path: string,
    lines: readonly [number, number],
    complexity?: readonly [number, number],
  ): ChangedFile => ({
    path,
    added: lines[0],
    deleted: lines[1],
    binary: false,
    ranges: [],
    folder: 'src',
    area: 'src',
    ...(complexity
      ? {
          complexity: {
            before: complexity[0],
            after: complexity[1],
            delta: complexity[1] - complexity[0],
            functions: [],
          },
        }
      : {}),
  })
  /**
   * Create a dated revision touching the supplied files.
   * @param id - Revision identifier.
   * @param date - Author date.
   * @param files - Changed paths.
   * @param extra - Field overrides.
   * @returns Commit fixture.
   */
  const commit = (
    id: string,
    date: string,
    files: ChangedFile[],
    extra: Partial<Commit> = {},
  ): Commit => ({
    id,
    date,
    files,
    name: 'A',
    email: 'a',
    parents: [],
    subject: 's',
    type: 'feat',
    title: 't',
    scope: '',
    summary: '',
    added: 0,
    deleted: 0,
    author: 'a',
    feature: '',
    reviewed: 'rules',
    findings: [],
    links: [],
    ...extra,
  })
  const history = [
    commit('c2', '2025-02-10', [file('src/a.ts', [5, 2], [4, 9])]),
    commit('c1', '2025-01-05', [
      file('src/a.ts', [10, 0], [0, 4]),
      file('src/lib/b.ts', [20, 0]),
      file('README.md', [3, 0]),
    ]),
    commit('c3', '2025-02-20', [
      file('src/a.ts', [1, 0]),
      file('src/lib/b.ts', [0, 20]),
      file('src/lib/c.ts', [7, 0], [0, 2]),
    ]),
    commit('merge', '2025-02-21', [file('x.ts', [9, 0])], {
      parents: ['a', 'b'],
    }),
    commit('shallow', '2025-02-22', [], { diffUnavailable: 'shallow' }),
    commit('undated', 'unknown', [file('y.ts', [9, 0])]),
  ]

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('timeScale', () => {
    it.each([
      ['an empty history', [], 10],
      ['a history within three months', ['2025-01-01', '2025-03-30'], 10],
      ['a multi-year history', ['2020-01-01', '2025-03-30'], 7],
      ['a history over a decade', ['2000-01-01', '2025-03-30'], 4],
    ] as const)(
      'should choose a readable step for %s',
      (_, dates, expected) => {
        const rows = dates.map((date, i) => commit(String(i), date, []))

        expect(timeScale(rows)).toBe(expected)
      },
    )

    it('should prefer the committer timestamp when present', () => {
      const rows = [
        commit('a', '2025-01-01', []),
        commit('b', '2025-01-02', [], { committedAt: '2026-01-02' }),
      ]

      expect(timeScale(rows)).toBe(7)
    })
  })

  describe('codebaseHistory', () => {
    it('should order usable revisions and align them to monthly periods', () => {
      const result = codebaseHistory(history, 7)

      expect(result.precision).toBe(7)
      expect(result.periods).toEqual(['2025-01', '2025-02'])
      expect([...result.files.keys()]).toEqual([
        'src/a.ts',
        'src/lib/b.ts',
        'README.md',
        'src/lib/c.ts',
      ])
      expect(result.files.get('src/a.ts')?.map((c) => c.id)).toEqual([
        'c1',
        'c2',
        'c3',
      ])
    })

    it('should derive the precision from the span when omitted', () => {
      expect(codebaseHistory(history).precision).toBe(10)
    })
  })

  describe('filesAt', () => {
    it('should rank files by complexity, then size, then path', () => {
      const files = filesAt(codebaseHistory(history, 7), 0)

      expect(files.map((f) => [f.path, f.lines, f.complexity])).toEqual([
        ['src/a.ts', 10, 4],
        ['src/lib/b.ts', 20, 0],
        ['README.md', 3, 0],
      ])
    })

    it('should order equally sized unmeasured files by path', () => {
      const rows = [
        commit('a', '2025-01-01', [file('b.md', [1, 0]), file('a.md', [1, 0])]),
      ]

      expect(filesAt(codebaseHistory(rows, 7), 0).map((f) => f.path)).toEqual([
        'a.md',
        'b.md',
      ])
    })

    it('should keep an emptied file only in the period that removed it', () => {
      const rows = [
        ...history,
        commit('c4', '2025-03-01', [file('README.md', [1, 0])]),
      ]
      const index = codebaseHistory(rows, 7)
      const removed = filesAt(index, 1, 'src/lib/').find(
        (f) => f.name === 'b.ts',
      )

      expect(removed).toMatchObject({ lines: 0, deleted: 20, commits: ['c3'] })
      expect(filesAt(index, 2, 'src/lib/').map((f) => f.name)).toEqual(['c.ts'])
    })

    it('should rank by another concern when asked', () => {
      const files = filesAt(codebaseHistory(history, 7), 1, 'src/', 'churn')

      expect(files.map((f) => [f.path, f.total, f.recent])).toEqual([
        ['src/lib/b.ts', 40, 20],
        ['src/a.ts', 18, 8],
        ['src/lib/c.ts', 7, 7],
      ])
    })
  })

  describe('codebaseAt', () => {
    it('should aggregate immediate children with period movement', () => {
      const nodes = codebaseAt(codebaseHistory(history, 7), 1)

      expect(nodes).toEqual([
        {
          name: 'src/',
          path: 'src/',
          folder: true,
          files: 2,
          lines: 21,
          complexity: 11,
          added: 13,
          deleted: 22,
          growth: 7,
          total: 11,
          recent: 7,
          commits: ['c2', 'c3'],
        },
        expect.objectContaining({ name: 'README.md', folder: false, lines: 3 }),
      ])
    })

    it('should total another concern through the period and inside it', () => {
      const nodes = codebaseAt(codebaseHistory(history, 7), 1, '', 'churn')

      expect(
        nodes.map((n) => [n.path, n.total, n.recent, n.complexity]),
      ).toEqual([
        ['src/', 65, 35, 11],
        ['README.md', 3, 0, 0],
      ])
    })

    it('should descend one folder at a time and order ties by name', () => {
      const rows = [
        commit('a', '2025-01-01', [
          file('src/z.ts', [2, 0]),
          file('src/b.ts', [2, 0]),
          file('src/lib/c.ts', [9, 0]),
        ]),
      ]

      expect(
        codebaseAt(codebaseHistory(rows, 7), 0, 'src/').map((n) => n.path),
      ).toEqual(['src/lib/', 'src/b.ts', 'src/z.ts'])
    })
  })

  describe('codebaseHistory', () => {
    it('should tally each period once per revision beside the file changes', () => {
      const rows = [
        commit('f1', '2025-01-05', [file('a.ts', [3, 1])], {
          type: 'fix',
          added: 3,
          deleted: 1,
        }),
        commit('f2', '2025-01-09', [file('a.ts', [2, 0])], { added: 2 }),
        commit('f3', '2025-02-01', [file('a.ts', [1, 0])]),
      ]
      const result = codebaseHistory(rows, 7)

      expect(result.periods).toEqual(['2025-01', '2025-02'])
      expect(result.pulse.map((p) => [p.churn, p.corrective])).toEqual([
        [
          { amount: 6, commits: ['f1', 'f2'] },
          { amount: 1, commits: ['f1'] },
        ],
        [
          { amount: 0, commits: [] },
          { amount: 0, commits: [] },
        ],
      ])
      expect(result.files.get('a.ts')?.map((c) => c.corrective)).toEqual([
        1, 0, 0,
      ])
    })
  })

  describe('codebaseTotals', () => {
    it('should total size and separate growth from reduction per period', () => {
      const rows = [
        ...history,
        commit('c4', '2025-02-25', [file('src/lib/c.ts', [0, 1], [2, 1])]),
      ]

      expect(codebaseTotals(codebaseHistory(rows, 7))).toEqual([
        {
          date: '2025-01',
          files: 3,
          lines: 33,
          complexity: 4,
          growth: 4,
          reduction: 0,
          commits: ['c1'],
        },
        {
          date: '2025-02',
          files: 3,
          lines: 23,
          complexity: 10,
          growth: 6,
          reduction: 0,
          commits: ['c2', 'c3', 'c4'],
        },
      ])
    })

    it('should treat an inventory baseline as a starting level, not growth', () => {
      const rows = [
        commit('root', '2025-01-01', [file('a.ts', [9, 0], [0, 8])], {
          baseline: { findings: [] },
        }),
      ]

      expect(codebaseTotals(codebaseHistory(rows, 7))[0]).toMatchObject({
        complexity: 8,
        growth: 0,
      })
    })

    it('should report a reduction when a file becomes simpler', () => {
      const rows = [
        commit('a', '2025-01-01', [file('a.ts', [9, 0], [0, 8])]),
        commit('b', '2025-02-01', [file('a.ts', [0, 3], [8, 5])]),
      ]

      expect(codebaseTotals(codebaseHistory(rows, 7))[1]).toMatchObject({
        complexity: 5,
        growth: 0,
        reduction: 3,
      })
    })
  })

  describe('pathTrajectory', () => {
    it('should follow a file through the periods that changed it', () => {
      const steps = pathTrajectory(codebaseHistory(history, 7), 'src/a.ts')

      expect(steps.map((s) => [s.date, s.lines, s.complexity])).toEqual([
        ['2025-01', 10, 4],
        ['2025-02', 14, 9],
      ])
    })

    it('should follow another concern for a file and for a folder', () => {
      const indexed = codebaseHistory(history, 7)

      expect(
        pathTrajectory(indexed, 'src/a.ts', 'churn').map((s) => s.total),
      ).toEqual([10, 18])
      expect(
        pathTrajectory(indexed, 'src/lib/', 'churn').map((s) => s.total),
      ).toEqual([20, 47])
    })

    it('should follow a nested folder and skip untouched periods', () => {
      const rows = [
        ...history,
        commit('c4', '2025-03-01', [file('README.md', [1, 0])]),
      ]
      const steps = pathTrajectory(codebaseHistory(rows, 7), 'src/lib/')

      expect(steps.map((s) => [s.date, s.lines, s.commits])).toEqual([
        ['2025-01', 20, ['c1']],
        ['2025-02', 7, ['c3']],
      ])
    })

    it('should return no steps for an unknown path', () => {
      expect(pathTrajectory(codebaseHistory(history, 7), 'none.ts')).toEqual([])
    })
  })
})
