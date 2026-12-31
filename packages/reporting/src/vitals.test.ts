/** @file Test headline health comparisons across adjacent windows. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Commit } from '@commit-fit/domain'
import { vitalKeys, vitals } from './vitals.js'

describe('vitals.ts', () => {
  /**
   * Create a dated revision with overridable evidence.
   * @param id - Revision identifier.
   * @param date - Author date.
   * @param extra - Field overrides.
   * @returns Commit fixture.
   */
  const commit = (id: string, date: string, extra: Partial<Commit> = {}) => {
    const row: Commit = {
      id,
      date,
      files: [],
      name: 'A',
      email: 'a',
      parents: [],
      subject: 's',
      type: 'feat',
      title: 't',
      scope: '',
      summary: '',
      added: 10,
      deleted: 0,
      author: 'a',
      feature: '',
      reviewed: 'rules',
      findings: [],
      links: [],
      ...extra,
    }
    return row
  }
  /**
   * Attach a measured complexity change.
   * @param delta - Net change.
   * @returns Commit fields carrying the measurement.
   */
  const complexity = (delta: number) => ({
    complexity: { before: 5, after: 5 + delta, delta, measured: 1 },
  })
  const finding = { rule: 'r', detail: 'd', severity: 'high' as const }
  /**
   * Look up one signal by key.
   * @param result - Computed signals.
   * @param key - Signal identifier.
   * @returns The matching comparison.
   */
  const item = (result: ReturnType<typeof vitals>, key: string) =>
    result.items.find((entry) => entry.key === key)

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('vitals', () => {
    it('should return empty comparisons for an empty selection', () => {
      const result = vitals([], 7)

      expect(result).toMatchObject({ days: 1, from: '', to: '' })
      expect(result.items.map((entry) => entry.key)).toEqual([...vitalKeys])
      expect(result.items.map((entry) => entry.current)).toEqual([
        null,
        null,
        null,
        null,
        null,
      ])
    })

    it('should compare equal windows ending on the newest commit day', () => {
      const rows = [
        commit('a', '2025-01-01', { ...complexity(4), type: 'fix' }),
        commit('b', '2025-01-02', { added: 30, deleted: 10 }),
        commit('c', '2025-01-03', { ...complexity(6), findings: [finding] }),
        commit('d', '2025-01-04', { ...complexity(-1), added: 2 }),
      ]
      const result = vitals(rows, 10)

      expect(result).toMatchObject({
        days: 2,
        from: '2025-01-03',
        to: '2025-01-04',
      })
      expect(item(result, 'complexity')).toEqual({
        key: 'complexity',
        current: 5,
        previous: 4,
        series: [4, 10, 9],
        commits: ['c'],
      })
      expect(item(result, 'flagged')).toMatchObject({
        current: 50,
        previous: 0,
        series: [0, 0, 100, 0],
        commits: ['c'],
      })
      expect(item(result, 'corrective')).toMatchObject({
        current: 0,
        previous: 50,
        commits: [],
      })
      expect(item(result, 'size')).toMatchObject({
        current: 6,
        previous: 25,
        commits: ['c', 'd'],
      })
    })

    it('should cap the window at thirty days and use the committer date', () => {
      const rows = [
        commit('old', '2024-01-01'),
        commit('mid', '2025-02-10', { added: 3 }),
        commit('new', '2020-01-01', { committedAt: '2025-03-20', added: 7 }),
      ]
      const result = vitals(rows, 7)

      expect(result).toMatchObject({ days: 30, from: '2025-02-19' })
      expect(item(result, 'size')).toMatchObject({ current: 7, previous: 3 })
      expect(item(result, 'size')?.series).toEqual([10, 3, 7])
    })

    it('should leave baselines, merges and unusable revisions unmeasured', () => {
      const rows = [
        commit('root', '2025-01-01', {
          ...complexity(90),
          baseline: { findings: [] },
        }),
        commit('extra', '2025-01-01', { added: 30 }),
        commit('merge', '2025-01-01', { parents: ['a', 'b'] }),
        commit('shallow', '2025-01-01', { diffUnavailable: 'shallow' }),
        commit('bad', 'unknown'),
      ]
      const result = vitals(rows, 7)

      expect(item(result, 'complexity')).toMatchObject({
        current: null,
        series: [],
        commits: [],
      })
      expect(item(result, 'size')).toMatchObject({
        current: 20,
        series: [20],
        commits: ['root', 'extra'],
      })
    })

    it('should measure source changes that arrived without a test change', () => {
      /**
       * Describe one changed path with a role.
       * @param role - Source or test.
       * @returns Changed file fixture.
       */
      const file = (role: 'source' | 'test') => ({
        path: role + '.ts',
        added: 1,
        deleted: 0,
        binary: false,
        ranges: [],
        folder: '',
        area: '',
        role,
      })
      const rows = [
        commit('a', '2025-01-01', { files: [file('source')] }),
        commit('b', '2025-01-02', { files: [file('source'), file('test')] }),
        commit('c', '2025-01-03', { files: [file('source')] }),
        commit('d', '2025-01-04', { files: [file('source'), file('test')] }),
        commit('e', '2025-01-04'),
      ]

      expect(item(vitals(rows, 10), 'untested')).toEqual({
        key: 'untested',
        current: 50,
        previous: 50,
        series: [100, 0, 100, 0],
        commits: ['c'],
      })
    })

    it('should keep only the thirty most recent trend points', () => {
      const rows = Array.from({ length: 40 }, (_, i) =>
        commit(String(i), '20' + String(10 + i) + '-01-01', { added: i }),
      )

      expect(item(vitals(rows, 4), 'size')?.series).toHaveLength(30)
    })
  })
})
