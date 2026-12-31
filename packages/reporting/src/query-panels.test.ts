/** @file Check lazy panel projections for an empty inventory. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { defaults, type Commit, type Finding } from '@commit-fit/domain'
import { panels, fileEntries } from './query-panels.js'
describe('query-panels.ts', () => {
  const unread = vi.fn()
  const located = { added: 2, deleted: 0, binary: false, ranges: [] }
  const blank: Omit<Commit, 'id' | 'findings' | 'files'> = {
    parents: [],
    name: 'Sam',
    email: 'sam@example.org',
    author: 'sam@example.org',
    date: '2026-01-01',
    subject: 'change',
    title: 'change',
    summary: '',
    type: 'feat',
    scope: '',
    feature: 'ui',
    added: 2,
    deleted: 0,
    links: [],
    reviewed: 'rules',
  }

  /**
   * Build a revision with the given findings and one measured source file.
   * @param id - Revision identifier.
   * @param findings - Findings reported for the revision.
   * @param deltas - Complexity change of each measured function, by name.
   * @returns Complete commit record.
   */
  function change(
    id: string,
    findings: Finding[],
    deltas: Record<string, number> = {},
  ): Commit {
    const functions = Object.entries(deltas).map(([name, delta]) => ({
      name,
      before: 1,
      after: 1 + delta,
      delta,
    }))
    return {
      ...blank,
      id,
      findings,
      files: [
        { ...located, path: 'README.md', folder: '.', area: 'Docs' },
        {
          ...located,
          path: 'src/a.ts',
          folder: 'src',
          area: 'Product',
          complexity: { before: 1, after: 2, delta: 1, functions },
        },
      ],
    }
  }

  /**
   * Select revisions for panels that read commits without any index.
   * @param commits - Selected revisions.
   * @returns Panel inputs whose index readers record any access.
   */
  function selection(commits: Commit[]) {
    return {
      report: {
        repo: 'repo',
        head: 'tip',
        generated: 'now',
        provider: 'offline',
        commits,
        profiles: [],
      },
      policy: defaults.reporting,
      commits,
      ids: new Set(commits.map((c) => c.id)),
      flagged: unread,
      files: unread,
      fileRows: unread,
      connections: unread,
      observed: unread,
      evidence: unread,
      markers: unread,
      experiments: unread,
    }
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('fileEntries', () => {
    it('should leave an empty inventory empty', () => {
      expect(fileEntries([])).toEqual([])
    })
  })
  describe('panels', () => {
    it('should resolve only the requested index for the priority panel', () => {
      const flagged = vi.fn().mockReturnValue([])
      const other = vi.fn()
      const report = {
        repo: 'repo',
        head: 'tip',
        generated: 'now',
        provider: 'offline',
        commits: [],
        profiles: [],
      }
      expect(
        panels.priority({
          report,
          policy: defaults.reporting,
          commits: [],
          ids: new Set(),
          flagged,
          files: other,
          fileRows: other,
          connections: other,
          observed: other,
          evidence: other,
          markers: other,
          experiments: other,
        }),
      ).toEqual([])
      expect(flagged).toHaveBeenCalledExactlyOnceWith()
      expect(other).toHaveBeenCalledTimes(0)
    })
    it('should group high severity, disabled check and dynamic execution findings by rule', () => {
      const commits = [
        change('c1', [
          { rule: 'Disabled checks', detail: 'skip', severity: 'medium' },
          { rule: 'Large change', detail: 'big', severity: 'high' },
          { rule: 'Naming', detail: 'style', severity: 'medium' },
        ]),
        change('c2', [
          { rule: 'Dynamic execution', detail: 'eval', severity: 'medium' },
          { rule: 'Large change', detail: 'big', severity: 'high' },
        ]),
      ]
      expect(
        panels
          .security(selection(commits))
          .map((entry) => [entry.label, entry.value, entry.ids]),
      ).toEqual([
        ['Large change', 2, ['c1', 'c2']],
        ['Disabled checks', 1, ['c1']],
        ['Dynamic execution', 1, ['c2']],
      ])
      expect(unread).toHaveBeenCalledTimes(0)
    })
    it('should rank functions that grew outside the baseline inventory', () => {
      const commits = [
        change('c1', [], { grow: 3, shrink: -1, same: 0 }),
        { ...change('c2', [], { inventory: 9 }), baseline: { findings: [] } },
        change('c3', [], { surge: 1200 }),
      ]
      expect(panels.complexity(selection(commits))).toEqual([
        {
          label: 'surge',
          value: 1200,
          detail: 'src/a.ts · 1 → 1,201',
          ids: ['c3'],
        },
        { label: 'grow', value: 3, detail: 'src/a.ts · 1 → 4', ids: ['c1'] },
      ])
      expect(unread).toHaveBeenCalledTimes(0)
    })
  })
})
