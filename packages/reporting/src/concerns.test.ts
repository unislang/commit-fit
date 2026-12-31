/** @file Test tracing one health concern across replayed periods. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangedFile, Commit } from '@commit-fit/domain'
import { codebaseHistory } from './codebase.js'
import { changedFile, measured, revision } from './commit.fixtures.js'
import { concernTotals } from './concerns.js'

describe('concerns.ts', () => {
  /**
   * Describe one changed source or test path.
   * @param path - Repository-relative path.
   * @param after - Complexity after the change, when measured.
   * @returns Changed file fixture.
   */
  const file = (path: string, after?: number): ChangedFile =>
    changedFile(path, {
      added: 4,
      deleted: 1,
      role: path.includes('.test.') ? 'test' : 'source',
      ...(after === undefined ? {} : { complexity: measured(0, after) }),
    })
  /**
   * Create a dated revision that adds five lines per touched file.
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
  ): Commit => revision(id, date, files, { added: 5 * files.length, ...extra })
  const finding = { rule: 'r', detail: 'd', severity: 'high' as const }
  const history = codebaseHistory(
    [
      commit('c1', '2025-01-10', [file('src/a.ts', 3)], {
        findings: [finding, finding],
      }),
      commit('c2', '2025-01-20', [file('src/a.ts'), file('src/a.test.ts')], {
        type: 'fix',
      }),
      commit('c3', '2025-02-05', [file('src/b.ts', 4)]),
    ],
    7,
  )

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('concernTotals', () => {
    it('should report complexity growth, reduction and the measured level', () => {
      expect(concernTotals(history, 'complexity')).toEqual([
        {
          date: '2025-01',
          added: 3,
          removed: 0,
          level: 3,
          commits: ['c1', 'c2'],
        },
        { date: '2025-02', added: 4, removed: 0, level: 7, commits: ['c3'] },
      ])
    })

    it.each([
      ['findings', [2, 0], [['c1'], []]],
      ['corrective', [1, 0], [['c2'], []]],
      ['untested', [1, 1], [['c1'], ['c3']]],
      ['churn', [15, 5], [['c1', 'c2'], ['c3']]],
    ] as const)(
      'should count %s per period with its evidence',
      (key, added, commits) => {
        expect(concernTotals(history, key)).toEqual([
          {
            date: '2025-01',
            added: added[0],
            removed: 0,
            level: null,
            commits: commits[0],
          },
          {
            date: '2025-02',
            added: added[1],
            removed: 0,
            level: null,
            commits: commits[1],
          },
        ])
      },
    )

    it('should return no rows for an empty history', () => {
      expect(concernTotals(codebaseHistory([]), 'findings')).toEqual([])
      expect(concernTotals(codebaseHistory([]), 'complexity')).toEqual([])
    })
  })
})
