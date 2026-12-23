// @vitest-environment jsdom
/** @file Verify that each comparison row, evidence filter and correction opens the right data. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { defaults, type Commit, type Report } from '@commit-fit/domain'
import { contributionPanel } from './contribution-panel.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('contribution-panel.ts', () => {
  const file = {
    path: 'lib.ts',
    role: 'source' as const,
    area: 'Product',
    folder: '.',
    ranges: [],
    added: 1,
    deleted: 0,
    binary: false,
  }

  const base: Commit = {
    id: 'a',
    author: 'alice',
    name: 'Alice',
    email: '',
    parents: ['p'],
    date: '2024-01-01',
    type: 'feat',
    title: '',
    subject: '',
    feature: '',
    scope: '',
    summary: '',
    links: [],
    findings: [],
    reviewed: 'rules',
    files: [file],
    added: 1,
    deleted: 0,
  }

  const commits = [
    {
      ...base,
      files: [file, { ...file, role: 'test' as const, path: 'check.ts' }],
    },
    { ...base, id: 'b' },
    { ...base, id: 'c', author: 'bob', name: '' },
    { ...base, id: 'd', author: 'bob', name: '' },
  ]

  const report: Report = {
    repo: 'local',
    generated: '',
    head: 'end',
    provider: 'local',
    reporting: {
      ...defaults.reporting,
      contributors: { minimumChanges: 2, followupDays: 30, excludeAuthors: [] },
    },
    profiles: [
      {
        author: 'alice',
        name: 'Alice',
        count: 2,
        churn: 9,
        review: false,
        patterns: {},
        signals: [{ id: 'a', source: 'end', kind: 'fix', date: '2024-01-10' }],
      },
    ],
    commits: [
      ...commits,
      { ...base, id: 'end', date: '2024-01-10' },
      { ...base, id: 'tip', date: '2024-03-02' },
    ],
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('contributionPanel', () => {
    it('should count documentation in the original revision when a language filter hides it', () => {
      const root = document.createElement('div')
      const revision = {
        ...base,
        files: [file, { ...file, path: 'README.md', role: 'docs' as const }],
      }
      const draw = contributionPanel(
        root,
        { ...report, commits: [revision] },
        vi.fn(),
      )
      draw([base])
      const selector = root.querySelector('select')
      expect(selector).toBeTruthy()
      selector
        ?.querySelector('option[value="docs"]')
        ?.setAttribute('selected', '')
      selector?.dispatchEvent(new Event('change'))
      expect(root.querySelector('.chosen i')?.getAttribute('style')).toContain(
        '100%',
      )
    })
    it('should compare filtered changes and open both sides of each attributed follow-up', () => {
      const root = document.createElement('div')
      const open = vi.fn()
      const draw = contributionPanel(root, { ...report, head: 'tip' }, open)
      draw(commits)
      expect(root.textContent).toContain('#1 · Alice')
      expect(root.textContent).toContain('#2 · bob')
      expect(root.querySelector<HTMLElement>('.chosen i')?.style.width).toBe(
        '50%',
      )
      const select = root.querySelector('select')
      assertFixture(select)
      select.value = 'followups'
      select.dispatchEvent(new Event('change'))
      const row = root.querySelector('details')
      assertFixture(row)
      row.dispatchEvent(new Event('toggle'))
      row.open = true
      row.dispatchEvent(new Event('toggle'))
      row.dispatchEvent(new Event('toggle'))
      expect(row.querySelectorAll('.contribution-example')).toHaveLength(0)
      row.querySelector<HTMLButtonElement>('.evidence-open')?.click()
      expect(row.querySelectorAll('.contribution-example')).toHaveLength(2)
      expect(row.querySelector('.contribution-more .chosen')).toBeNull()
      expect(row.querySelector('.contribution-more')?.textContent).toContain(
        'Test additions',
      )
      expect(
        Array.from(row.querySelectorAll('dd'), (n) => n.textContent),
      ).toEqual(['2', '1', '0'])
      const group = row.querySelector('select')
      assertFixture(group)
      group.selectedIndex = 1
      group.dispatchEvent(new Event('change'))
      for (const button of row.querySelectorAll<HTMLButtonElement>(
        '.contribution-example button',
      ))
        button.click()
      expect(open.mock.calls).toEqual([['a'], ['end']])
      group.selectedIndex = 2
      group.dispatchEvent(new Event('change'))
      expect(row.textContent).toContain('No explicit link')
      expect(row.querySelectorAll('.contribution-example')).toHaveLength(1)
      draw([base])
      expect(root.textContent).toContain('Small sample')
      expect(root.textContent).not.toContain('bob')
      expect(select.value).toBe('followups')
    })
    it('should handle missing observations and empty evidence groups without stale ranks', () => {
      const root = document.createElement('div')
      const draw = contributionPanel(root, report, vi.fn())
      draw([])
      expect(root.textContent).toContain('No individual changes')
      draw([{ ...base, id: 'b' }])
      const select = root.querySelector('select')
      assertFixture(select)
      /**
       * Expand the first contributor for the requested measure.
       * @param key - Measure selected by the reader.
       * @returns The expanded disclosure.
       */
      const expand = (key: string) => {
        select.value = key
        select.dispatchEvent(new Event('change'))
        const row = root.querySelector('details')
        assertFixture(row)
        row.open = true
        row.dispatchEvent(new Event('toggle'))
        return row
      }
      expect(expand('gains').textContent).toContain('No eligible observations')
      const row = expand('invalid')
      const choice = row.querySelector('select')
      assertFixture(choice)
      choice.selectedIndex = 1
      choice.dispatchEvent(new Event('change'))
      expect(row.textContent).toContain('No changes in this group')
    })
  })
})
