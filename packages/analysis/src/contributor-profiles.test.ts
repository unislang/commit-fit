/** @file Test ancestry evidence and contributor aggregation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import assert from 'node:assert/strict'
import { analyze } from '@commit-fit/analysis'
import { compile, baseline } from '@commit-fit/analysis'

describe('contributor-profiles.ts', () => {
  /**
   * Build an analyzed history node.
   * @param id - Commit ID.
   * @param parents - Parent IDs.
   * @param message - Link-bearing message.
   * @returns Commit fixture.
   */
  function commit(id: string, parents: string[], message = '') {
    return analyze({
      id,
      parents,
      message,
      subject: 'Review',
      diff: '',
      files: [],
      name: 'Alex',
      email: 'alex@example.com',
      date: '2026-01-01',
    })
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compile', () => {
    it('should keep root execution alerts and exclude structural inventory from contributor flags', () => {
      const original = commit('root', [])
      original.findings.push(
        ...['Large patch', 'Test gap', 'Dynamic execution'].map((rule) => ({
          rule,
          severity: 'medium' as const,
          detail: 'fixture',
        })),
      )
      original.findings.push({
        rule: 'Complexity increase',
        severity: 'medium',
        detail: 'growth',
        location: {
          path: 'a.ts',
          symbol: 'run',
          basis: 'measurement',
          before: 0,
          after: 10,
        },
      })
      const root = baseline(original)
      assert.deepEqual(
        root.findings.map((f) => f.rule),
        ['Dynamic execution'],
      )
      assert.deepEqual(
        root.baseline?.findings.map((f) => f.rule),
        ['Large patch', 'Test gap', 'Complexity increase'],
      )
      assert.deepEqual(compile([root]).profiles[0]?.patterns, {
        'Dynamic execution': 1,
      })
      assert.equal(original.findings.length, 4)
      assert.equal(baseline(root), root)
      const limited = { ...original, parents: ['unseen'] }
      assert.equal(baseline(limited), limited)
    })
    it('should count even rule names inherited from Object without modifying findings', () => {
      const source = commit('a', [])
      const findings = ['constructor', '__proto__', '__proto__'].map(
        (rule) => ({
          rule,
          detail: 'a',
          severity: 'medium' as const,
        }),
      )
      const result = compile([{ ...source, findings }])
      assert.equal(result.profiles[0]?.patterns['constructor'], 1)
      assert.equal(result.profiles[0].patterns['__proto__'], 1)
      assert.equal(findings.length, 3)
    })
    it('should ignore ambiguous hashes, missing commits and unrelated branches', () => {
      const root = commit('aaa00001', [])
      const side = commit('aaa00002', [root.id])
      const main = commit(
        'bbb00001',
        [root.id],
        'Fixes: aaa00002\nFixes: aaa0000\nFixes: 0000000',
      )
      const result = compile([root, side, main])
      assert.deepEqual(result.profiles[0]?.signals, [])
      assert.ok(result.commits.every((c) => !c.findings.length))
    })
    it('should count each ancestor once across merges', () => {
      const a = commit('a0000000', [])
      const b = commit('b0000000', [a.id])
      const c = commit('c0000000', [a.id])
      const merge = commit('d0000000', [b.id, c.id])
      const d = commit(
        'e0000000',
        [merge.id],
        'Fixes: b000000\nFixes: b0000000',
      )
      const e = commit('f0000000', [d.id], 'Reverts: b0000000\nFixes: c0000000')
      const input = [a, b, c, merge, d, e]
      const result = compile(input)
      assert.ok(input.every((x) => !x.findings.length))
      assert.deepEqual(compile(result.commits), result)
      assert.equal(result.profiles[0]?.count, 5)
      assert.equal(result.profiles[0].signals.length, 2)
      assert.equal(result.profiles[0].review, true)
      assert.equal(result.commits[1]?.findings.length, 2)
    })
    it('should count repeated patterns once per change and skip missing history', () => {
      const a = commit('aaaaaaaa', ['missing'])
      const b = commit('bbbbbbbb', [a.id])
      for (const c of [a, b])
        c.findings.push({ rule: 'Test', severity: 'medium', detail: 'x' })
      const outside = commit('cccccccc', [])
      const merge = commit('dddddddd', [a.id, b.id])
      const last = commit(
        'eeeeeeee',
        [merge.id],
        'Fixes: cccccccc\nFixes: deadbeef11111',
      )
      assert.equal(
        compile([a, b, outside, merge, last]).profiles[0]?.patterns.Test,
        2,
      )
    })
    it('should skip a correction listed before the author of its ancestor', () => {
      const root = { ...commit('a0000000', []), author: 'other@example.com' }
      const next = commit('b0000000', [root.id], 'Fixes: a0000000')
      const result = compile([next, root])
      expect(result.profiles.map((p) => p.signals)).toEqual([[], []])
      expect(result.commits.map((c) => c.findings)).toEqual([[], []])
    })
    it('should not attribute a shallow boundary or link a correction to an unavailable diff', () => {
      const boundary = {
        ...commit('a0000000', ['missing']),
        diffUnavailable: 'shallow' as const,
      }
      const next = commit('b0000000', [boundary.id], 'Fixes: a0000000')
      expect(compile([boundary, next]).profiles).toMatchObject([
        { count: 1, signals: [] },
      ])
    })
  })
})
