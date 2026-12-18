/** @file Test entropy, co-change limits and ancestry filters. */

import { test, expect } from 'vitest'
import { defaults, type Commit } from '@commit-fit/domain'
import { entropy, signals, sinceRevision } from './signals.js'
test('dispersion, coupled paths, observed peaks, owners and ancestry remain distinct', () => {
  const c: Commit = {
    id: 'a',
    parents: [],
    name: 'Sam',
    author: 's',
    email: 's',
    subject: 'Fix',
    date: '',
    feature: 'a',
    scope: '',
    title: 't',
    summary: '',
    links: [],
    reviewed: 'rules',
    findings: [],
    added: 4,
    deleted: 0,
    type: 'fix',
    files: ['z', 'a'].map((path) => ({
      path,
      folder: '.',
      area: 'A',
      ranges: [],
      added: 2,
      deleted: 0,
      binary: false,
    })),
  }
  expect(entropy(c)).toEqual({ files: 2, bits: 1, share: 1 })
  const other = {
    ...c,
    id: 'b',
    parents: ['a'],
    author: 'l',
    name: 'Lee',
    findings: [
      { severity: 'medium' as const, rule: 'Test gap', detail: 'test' },
    ],
  }
  for (const file of c.files)
    file.complexity = {
      before: 2,
      after: 10,
      delta: 8,
      functions: [{ name: 'x', before: 2, after: 10, delta: 8 }],
    }
  const third = {
    ...c,
    id: 'c',
    parents: ['a'],
    files: ['new', 'b', 'c'].map((path) => ({
      path,
      folder: '.',
      area: 'A',
      ranges: [],
      added: 0,
      deleted: 0,
      binary: true,
    })),
  }
  const all = [
    c,
    other,
    third,
    { ...c, id: 'd', files: [], parents: ['b', 'c'] },
  ]
  const result = signals(all, {
    ...defaults.reporting,
    entropyFiles: 2,
    cochangeMaxFiles: 2,
    frequentChanges: 2,
  })
  expect(result.skipped).toBe(1)
  expect(result.coupled).toEqual([{ a: 'a', b: 'z', ids: ['a', 'b'] }])
  expect(result.inventory[0]).toMatchObject({
    complex: true,
    authors: ['Sam', 'Lee'],
    flags: 1,
    frequent: true,
  })
  expect(result.spread).toHaveLength(2)
  expect(sinceRevision(all, 'b').map((x) => x.id)).toEqual(['c', 'd'])
  expect(sinceRevision(all, 'd')).toEqual([])
  expect(
    signals([c], { ...defaults.reporting, entropyFiles: 2, entropyShare: 1 })
      .coupled,
  ).toHaveLength(0)
})
