/** @file Check branch isolation, evidence ranking and credit for measured reductions. */

import { test, expect } from 'vitest'
import { type Commit, type Finding } from '@commit-fit/domain'
import { reviewHistory } from './review-history.js'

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
function commit(id: string, parents: string[], ...findings: Finding[]): Commit {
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
test('counts each rule once per ancestor, restores fork state and respects a missing parent boundary', () => {
  const root = commit('a', [])
  root.baseline = { findings: [growth] }
  const b = commit('b', ['a'], growth, growth)
  const c = commit('c', ['a'], growth)
  const merged = commit('d', ['b', 'c'])
  const next = commit('e', ['d'], growth)
  const missing = commit('f', ['unknown'], growth)
  const result = reviewHistory([root, b, c, merged, next, missing, missing])
  expect(result.inventory).toBe(1)
  expect(result.queue.map((r) => [r.id, r.previous, r.occurrences])).toEqual([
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
test('keeps high severity first, explains contextual alerts and separates different functions', () => {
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
  expect(queue.find((r) => r.location?.symbol === 'other')?.occurrences).toBe(1)
  expect(queue.find((r) => r.location?.basis === 'pattern')?.reason).toContain(
    'text match',
  )
})
test('highlights surviving functions, ignores removals and shows offsetting file growth', () => {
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
