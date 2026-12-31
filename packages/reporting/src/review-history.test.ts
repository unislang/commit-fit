/** @file Check branch isolation, evidence ranking and credit for measured reductions. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { type Commit, type Finding } from '@commit-fit/domain'
import { reviewHistory } from './review-history.js'

describe('review-history.ts', () => {
  const growth: Finding = {
    severity: 'medium',
    rule: 'Complexity increase',
    detail: 'function grew',
    location: { path: 'a.ts', symbol: 'run', basis: 'measurement', after: 11 },
  }

  /**
   * Build a revision with explicit evidence and a path-level complexity change.
   * @param id - Fixture identifier.
   * @param parents - Ordered parent IDs.
   * @param findings - Evidence attributed to the revision.
   * @returns Complete fixture record.
   */
  function commit(
    id: string,
    parents: string[],
    ...findings: Finding[]
  ): Commit {
    return {
      id,
      parents,
      findings,
      date: 'today',
      email: '',
      name: 'dev',
      author: 'dev',
      subject: '',
      type: 'chore',
      title: '',
      scope: '',
      feature: '',
      summary: '',
      added: 1,
      deleted: 1,
      links: [],
      reviewed: 'rules',
      files: [],
    }
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reviewHistory', () => {
    it('should count each rule once per ancestor, restore fork state and respect a missing parent boundary', () => {
      const root = commit('a', [])
      root.baseline = { findings: [growth] }
      const b = commit('b', ['a'], growth, growth)
      const c = commit('c', ['a'], growth)
      const merged = commit('d', ['b', 'c'])
      const next = commit('e', ['d'], growth)
      const missing = commit('f', ['unknown'], growth)
      const result = reviewHistory([root, b, c, merged, next, missing, missing])
      expect(result.inventory).toBe(1)
      expect(
        result.queue.map((r) => [r.id, r.previous, r.occurrences]),
      ).toEqual([
        ['e', 'b', 3],
        ['c', 'a', 2],
        ['b', 'a', 2],
        ['b', 'a', 2],
        ['f', undefined, 1],
      ])
      expect(result.queue.every((r) => r.priority === 'Elevated')).toBe(true)
      expect(reviewHistory([missing], 12).queue[0]?.priority).toBe('Review')
      expect(root.findings).toEqual([])
    })
    it('should keep high severity first, explain contextual alerts and separate different functions', () => {
      const signal: Finding = {
        rule: 'Dynamic execution',
        severity: 'high',
        detail: 'source',
      }
      const testOnly: Finding = {
        ...growth,
        location: { path: 'a.test.ts', basis: 'syntax', test: true },
      }
      const other: Finding = {
        ...growth,
        location: { path: 'a.ts', basis: 'measurement', symbol: 'other' },
      }
      const pattern: Finding = {
        ...signal,
        severity: 'medium',
        location: { basis: 'pattern', path: 'run.py' },
      }
      const follow = { ...growth, rule: 'Follow-up' }
      const queue = reviewHistory([
        commit('a', [], growth),
        commit('b', ['a'], testOnly, other, pattern, follow, signal),
      ]).queue
      expect(queue.map((r) => r.priority)).toEqual([
        'High',
        'Elevated',
        'Elevated',
        'Review',
        'Review',
        'Context',
      ])
      expect(
        queue.find((r) => r.location?.symbol === 'other')?.occurrences,
      ).toBe(1)
      expect(
        queue.find((r) => r.location?.basis === 'pattern')?.reason,
      ).toContain('text match')
    })
    it('should highlight surviving functions, ignore removals and show offsetting file growth', () => {
      const c = commit('after', ['before'])
      const score = { before: 100, after: 109, delta: 9 }
      c.files = [
        {
          path: 'notes',
          folder: '',
          area: 'Docs',
          added: 1,
          deleted: 0,
          ranges: [],
          binary: false,
        },
        {
          path: 'a.ts',
          folder: '',
          area: 'Product',
          binary: false,
          ranges: [],
          added: 1,
          deleted: 1,
          complexity: {
            ...score,
            functions: [
              { name: '(anonymous) #10', before: 11, after: 5, delta: -6 },
              { name: 'removed', before: 60, after: 0, delta: -60 },
              { name: 'other', before: 20, after: 12, delta: -8 },
              { name: 'analyze', before: 70, after: 14, delta: -56 },
              { name: 'new', before: 0, after: 12, delta: 12 },
              { name: 'tiny', before: 2, after: 1, delta: -1 },
            ],
          },
        },
      ]
      expect(reviewHistory([c]).improved).toMatchObject([
        { symbol: 'analyze', delta: -56, fileDelta: 9 },
        { symbol: 'other', delta: -8 },
      ])
      expect(
        reviewHistory([{ ...c, parents: ['left', 'right'] }]).improved,
      ).toEqual([])
    })
    it('should use the full chain for filtered results and rank length alone below repeated complexity', () => {
      const length = { ...growth, rule: 'Long Method' }
      const first = commit('a', [], length, growth)
      const second = commit('b', ['a'], length, growth)
      const result = reviewHistory([first, second], 12, [second])
      expect(result.queue).toMatchObject([
        { id: 'b', previous: 'a', occurrences: 2, priority: 'Elevated' },
        { id: 'b', previous: 'a', occurrences: 2, priority: 'Review' },
      ])
      const callback = {
        ...growth,
        location: {
          basis: 'measurement' as const,
          path: 'a.ts',
          symbol: '(anonymous)',
        },
      }
      expect(
        reviewHistory([commit('a', [], callback), commit('b', ['a'], callback)])
          .queue[0]?.occurrences,
      ).toBe(1)
    })
    it('should link only contiguous decreases on the tip branch, excluding removals, gaps and high severity', () => {
      /**
       * Record a real transition for the named function.
       * @param id - Revision name.
       * @param parent - Earlier revision name.
       * @param before - Parent complexity.
       * @param after - Updated complexity.
       * @returns A revision with one changed function.
       */
      function change(
        id: string,
        parent: string,
        before: number,
        after: number,
      ) {
        const revision = commit(id, [parent])
        const score = { before, after, delta: after - before }
        revision.files = [
          {
            path: 'a.ts',
            folder: '.',
            area: 'Product',
            added: 0,
            deleted: 1,
            binary: false,
            ranges: [],
            complexity: { ...score, functions: [{ ...score, name: 'run' }] },
          },
        ]
        return revision
      }
      const earlier = change('a', 'root', 5, 11)
      earlier.findings = [growth, { ...growth, severity: 'high' }]
      const lower = change('b', 'a', 11, 5)
      const items = reviewHistory([earlier, lower]).queue
      expect(items[0]).toHaveProperty('priority', 'High')
      expect(items[1]).toMatchObject({
        priority: 'Context',
        later: { id: 'b', after: 5 },
      })
      const partial = reviewHistory([earlier, change('b', 'a', 11, 10)])
        .queue[1]
      expect(partial).toMatchObject({
        priority: 'Elevated',
        later: { id: 'b', after: 10 },
      })
      expect(partial).toHaveProperty(
        'reason',
        expect.stringContaining('still meets'),
      )
      expect(earlier.findings[0]).toEqual(growth)
      for (const tip of [
        change('b', 'a', 11, 0),
        change('b', 'a', 11, 13),
        change('b', 'a', 10, 3),
        commit('c', ['other']),
        commit('m', ['a', 'b']),
      ])
        expect(reviewHistory([earlier, tip]).queue[1]).toHaveProperty(
          'priority',
          'Elevated',
        )
      const introduced = change('start', 'root', 0, 23)
      introduced.findings = [
        {
          ...growth,
          location: {
            path: 'a.ts',
            basis: 'measurement',
            symbol: 'run',
            after: 23,
          },
        },
      ]
      const minor = change('tweak', 'start', 23, 24)
      const reduced = change('extract', 'tweak', 24, 10)
      const series = [introduced, minor, reduced]
      expect(reviewHistory(series).queue[0]).toMatchObject({
        priority: 'Elevated',
        later: { id: 'extract', after: 10 },
      })
      expect(
        reviewHistory([...series, change('simplify', 'extract', 10, 8)])
          .queue[0],
      ).toMatchObject({
        priority: 'Context',
        later: { id: 'simplify', after: 8 },
      })
      expect(
        reviewHistory([...series, change('rebound', 'extract', 10, 25)])
          .queue[0],
      ).not.toHaveProperty('later')
      expect(
        reviewHistory([
          introduced,
          change('remove', 'start', 23, 0),
          change('replace', 'remove', 0, 4),
        ]).queue[0],
      ).not.toHaveProperty('later')
      const gap = commit('gap', ['a'])
      gap.files = [
        {
          path: 'a.ts',
          folder: '.',
          area: 'Product',
          added: 1,
          deleted: 1,
          binary: false,
          ranges: [],
          unmeasured: 'Unable to parse source',
        },
      ]
      expect(
        reviewHistory([earlier, gap, change('c', 'gap', 11, 4)]).queue[1],
      ).toHaveProperty('priority', 'Elevated')
    })
  })
})
