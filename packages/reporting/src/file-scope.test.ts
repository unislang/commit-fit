/** @file Check per-path filtering, baseline findings, totals and immutable input. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import type { Commit, Finding } from '@commit-fit/domain'
import { locatedPaths, scopeCommit } from './file-scope.js'

describe('file-scope.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('scopeCommit', () => {
    it('should project only file matching both dimensions and keep unlocated context', () => {
      const file = {
        path: 'a.ts',
        language: 'TS',
        folder: '.',
        area: '.',
        added: 2,
        deleted: 1,
        binary: false,
        ranges: [],
      }
      const shared: Finding = {
        severity: 'medium',
        rule: 'audit',
        detail: 'review',
      }
      const findings: Finding[] = [
        shared,
        ...['a.ts', 'b.py'].map((path) => ({
          ...shared,
          location: { path, basis: 'pattern' as const },
        })),
      ]
      const c: Commit = {
        id: 'id',
        name: 'a',
        author: 'a',
        email: '',
        date: 'today',
        parents: [],
        title: 'a',
        subject: '',
        type: 'feat',
        scope: '',
        summary: '',
        feature: 'x',
        reviewed: 'rules',
        links: [],
        added: 6,
        deleted: 2,
        files: [
          {
            ...file,
            complexity: { before: 2, after: 5, delta: 3, functions: [] },
          },
          {
            ...file,
            path: 'b.py',
            project: 'web',
            language: 'Python',
            added: 4,
          },
        ],
        findings,
        baseline: { findings },
      }
      expect(scopeCommit(c, { project: '', language: '' })).toBe(c)
      const filtered = scopeCommit(c, { project: '.', language: 'TS' })
      expect(filtered).toMatchObject({
        added: 2,
        deleted: 1,
        complexity: { before: 2, after: 5, delta: 3, measured: 1 },
      })
      expect(filtered.findings).toEqual(findings.slice(0, 2))
      expect(filtered.baseline?.findings).toEqual(filtered.findings)
      expect(scopeCommit(filtered, { project: '', language: 'TS' })).toBe(
        filtered,
      )
      const python = scopeCommit(
        { ...c, baseline: undefined },
        { project: 'web', language: '' },
      )
      expect(python.files.map((f) => f.path)).toEqual(['b.py'])
      expect(python.complexity).toBeUndefined()
      expect(scopeCommit(c, { project: 'web', language: 'TS' }).files).toEqual(
        [],
      )
      expect(c.files).toHaveLength(2)
    })
  })

  describe('locatedPaths', () => {
    const finding: Finding = { severity: 'medium', rule: 'audit', detail: 'x' }
    const base: Commit = {
      id: 'id',
      name: 'a',
      author: 'a',
      email: '',
      date: 'today',
      parents: [],
      title: 'a',
      subject: '',
      type: 'feat',
      scope: '',
      summary: '',
      feature: 'x',
      reviewed: 'rules',
      links: [],
      added: 0,
      deleted: 0,
      files: [],
      findings: [],
    }

    it('should list each located path once and skip whole-commit findings', () => {
      const located = {
        ...finding,
        location: { path: 'a.ts', basis: 'pattern' as const },
      }
      const other = {
        ...finding,
        location: { path: 'b.ts', basis: 'pattern' as const },
      }
      const findings = [finding, located, located, other]
      expect([...locatedPaths({ ...base, findings })]).toEqual(['a.ts', 'b.ts'])
    })

    it('should return no paths when no finding names a file', () => {
      expect(locatedPaths({ ...base, findings: [finding] }).size).toBe(0)
    })
  })
})
