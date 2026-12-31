/** @file Test entropy, co-change limits and ancestry filters. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { defaults, type Commit } from '@commit-fit/domain'
import {
  entropy,
  inventory,
  coupling,
  dispersion,
  sinceRevision,
} from './signals.js'

describe('signals.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('coupling', () => {
    it('should measure dispersion, coupling, ownership and observed peaks', () => {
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
      const policy = {
        ...defaults.reporting,
        entropyFiles: 2,
        cochangeMaxFiles: 2,
        frequentChanges: 2,
      }
      const result = coupling(all, policy)
      const capped = coupling([{ ...c, id: 'old' }, ...all], {
        ...policy,
        cochangePairBudget: 2,
      })
      expect(capped).toMatchObject({
        skipped: 1,
        budgetSkipped: 1,
        coupled: [{ a: 'a', b: 'z', ids: ['a', 'b'] }],
      })
      const mixed = coupling(
        [c, other, { ...third, files: [...third.files, ...c.files] }],
        { ...policy, cochangeMaxFiles: 5 },
      )
      expect(mixed.coupled).toEqual([{ a: 'a', b: 'z', ids: ['a', 'b', 'c'] }])
      expect(
        coupling([third, c], {
          ...policy,
          cochangeMaxFiles: 3,
          cochangePairBudget: 2,
        }),
      ).toMatchObject({ budgetSkipped: 1, coupled: [] })
      expect(result.skipped).toBe(1)
      const hubs = coupling([third, { ...third, id: 'e' }], {
        ...policy,
        cochangeMaxFiles: 3,
        couplingNeighbors: 2,
      })
      expect(hubs.coupled).toEqual([
        { a: 'b', b: 'new', ids: ['c', 'e'] },
        { a: 'b', b: 'c', ids: ['c', 'e'] },
        { a: 'c', b: 'new', ids: ['c', 'e'] },
      ])
      expect(hubs.hubs.map((hub) => hub.path)).toEqual(['b', 'new', 'c'])
      expect(result.coupled).toEqual([{ a: 'a', b: 'z', ids: ['a', 'b'] }])
      expect(inventory(all, policy)[0]).toMatchObject({
        complex: true,
        authors: ['Sam', 'Lee'],
        flags: 0,
        associatedOnly: 1,
        frequent: true,
      })
      const direct = {
        rule: 'Long Method',
        detail: 'x',
        severity: 'medium' as const,
        location: { path: 'z', basis: 'measurement' as const },
      }
      const findings = [...other.findings, direct, direct]
      expect(inventory([c, { ...other, findings }], policy)).toMatchObject([
        { path: 'z', flags: 1, associatedOnly: 0 },
        { path: 'a', flags: 0, associatedOnly: 1 },
      ])
      expect(dispersion(all, policy)).toHaveLength(2)
      expect(sinceRevision(all, 'b').map((x) => x.id)).toEqual(['c', 'd'])
      expect(sinceRevision(all, 'd')).toEqual([])
      expect(
        coupling([c], {
          ...defaults.reporting,
          entropyFiles: 2,
          entropyShare: 1,
        }).coupled,
      ).toHaveLength(0)
    })
  })
})
