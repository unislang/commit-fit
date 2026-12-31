/** @file Check the dashboard and organization projections against repeated files and private metadata. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import type { Commit, Report } from '@commit-fit/domain'
import { selectionSummary, portfolioEntry } from './summary.js'

describe('summary.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('selectionSummary', () => {
    it('should preserve source order and count a label at most once per change', () => {
      const first: Commit = {
        id: 'one',
        parents: [],
        author: 'private',
        email: 'private',
        name: 'Name',
        subject: 'Add parser',
        date: '2025-01-03',
        added: 5,
        deleted: 3,
        type: 'feat',
        scope: 'src',
        feature: 'parser',
        title: 'feat(src): add parser',
        summary: 'Add',
        reviewed: 'rules',
        findings: [{ severity: 'medium', detail: 'private', rule: 'Gap' }],
        links: [],
        files: [
          {
            path: 'src/parser.ts',
            folder: 'src',
            area: 'code',
            ranges: [],
            added: 5,
            deleted: 3,
            binary: false,
          },
        ],
      }
      const second = { ...first, id: 'two', findings: [] }
      const rows = Object.freeze([first, second])
      const stats = selectionSummary(rows, () => ['src', 'src'])
      expect(stats.groups.get('src')).toEqual({ total: 2, flags: 1 })
      expect(stats.months.get('2025-01')).toEqual({ total: 2, flags: 1 })
      expect(stats).toMatchObject({
        added: 10,
        deleted: 6,
        files: 1,
        flagged: 1,
      })
      const located = {
        ...first,
        findings: [
          {
            rule: 'one',
            detail: 'a',
            severity: 'medium' as const,
            location: { path: 'src/parser.ts', basis: 'pattern' as const },
          },
        ],
      }
      const summary = selectionSummary(
        [first, located],
        (c) => c.files.map((f) => f.path),
        true,
      )
      expect(summary.groups.get('src/parser.ts')).toEqual({
        total: 2,
        flags: 1,
      })
      expect(summary.flagged).toBe(2)
      const report = {
        repo: 'widget',
        commits: [...rows],
        profiles: [],
        generated: 'today',
        provider: 'offline',
        head: second.id,
      }
      const label = { name: 'widget', owner: 'lab' }
      const empty = portfolioEntry(report, label, 'key')
      expect(empty).toMatchObject({
        grade: {
          letter: 'Unrated',
          confidence: 'Low',
          version: 1,
          windowDays: 90,
        },
        commits: 2,
        lines: 16,
        flagged: 1,
        limited: false,
        last: null,
      })
      const item = portfolioEntry(
        {
          ...report,
          automation: {
            workflows: [],
            dependabot: [],
            comparison: { captured: 'private', keys: null },
          },
        },
        label,
        'key',
      )
      expect(JSON.stringify(item)).not.toContain('private')
    })
  })

  describe('portfolioEntry', () => {
    it('should publish identity, compact checks, dependency and activity evidence when recorded', () => {
      const report: Report = {
        repo: 'widget',
        commits: [],
        profiles: [],
        generated: 'today',
        provider: 'offline',
        head: 'abc',
        health: [
          {
            id: 'stale',
            title: 'Stale history',
            severity: 'medium',
            action: 'Internal follow-up',
            conditions: {
              all: [{ fact: 'days', operator: 'greaterThan', value: 90 }],
            },
            status: 'review',
            observations: {},
          },
        ],
        sbom: {
          source: 'github',
          captured: 'today',
          format: 'spdx',
          relationships: 0,
          direct: 0,
          unknownLicenses: 0,
          multipleVersions: 0,
          packages: [],
        },
        activity: {
          windowDays: 90,
          latestAt: '2025-01-03T00:00:00.000Z',
          daysSince: 1,
          recent: 1,
          previous: 0,
          excluded: 0,
          limited: true,
        },
      }
      const entry = portfolioEntry(
        report,
        { name: 'widget', owner: 'lab' },
        'key',
        {
          id: 'R_1',
          ownerId: 'O_1',
          name: 'widget',
          branch: 'main',
          archived: false,
          fork: false,
          disabled: false,
          private: true,
        },
      )
      expect(entry).toMatchObject({
        repositoryId: 'R_1',
        branch: 'main',
        dependencies: 0,
        last: '2025-01-03T00:00:00.000Z',
        limited: true,
        commits: 0,
        contributors: 0,
        flagged: 0,
        lines: 0,
      })
      expect(entry.checks).toEqual([
        {
          id: 'stale',
          title: 'Stale history',
          status: 'review',
          severity: 'medium',
        },
      ])
      expect(entry.automation).toBeUndefined()
    })
  })
})
