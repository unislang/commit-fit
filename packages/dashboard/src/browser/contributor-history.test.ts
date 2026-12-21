// @vitest-environment jsdom
/** @file Test contributor summaries and linked follow-ups. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { contributorHistory } from './contributor-history.js'
import type { Profile } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

describe('contributor-history.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('contributorHistory', () => {
    it('should align counts with both sides of every follow-up and filters the right author', () => {
      const base: Profile = {
        author: 'ada',
        name: 'Ada',
        patterns: { Small: 1, Large: 12 },
        count: 15,
        churn: 32,
        review: true,
        signals: [
          {
            date: '2025-01-01',
            id: '0123456789a',
            source: 'abcdef01234',
            kind: 'fix',
          },
        ],
      }
      const root = document.createElement('div')
      const filter = vi.fn(),
        open = vi.fn()
      contributorHistory(root, [base], new Set(), filter, open)
      expect(root.textContent).toContain('No contributors')
      root.replaceChildren()
      contributorHistory(
        root,
        [
          base,
          {
            ...base,
            name: '',
            author: 'pat',
            review: false,
            churn: 1,
            count: 1,
            patterns: {},
            signals: [],
          },
        ],
        new Set(['ada', 'pat']),
        filter,
        open,
      )
      for (const d of root.querySelectorAll('details')) {
        d.dispatchEvent(new Event('toggle'))
        d.open = true
        d.dispatchEvent(new Event('toggle'))
        d.dispatchEvent(new Event('toggle'))
      }
      expect(root.querySelectorAll('.profile-body')).toHaveLength(2)
      expect(root.textContent).toContain('1 line changed')
      expect(root.textContent).toContain('No linked fixes')
      expect(root.textContent).toContain('1 linked change')
      expect(root.querySelector('tbody th')?.textContent).toBe('Large')
      expect(root.querySelectorAll('td button')).toHaveLength(0)
      root.querySelector<HTMLButtonElement>('.evidence-open')?.click()
      for (const b of root.querySelectorAll<HTMLButtonElement>(
        '.profile-tools button, td button',
      ))
        b.click()
      expect(filter.mock.calls).toEqual([['ada'], ['pat']])
      expect(open.mock.calls).toEqual([['0123456789a'], ['abcdef01234']])
    })
    it('should page contributors independently from each author’s follow-ups and rules', () => {
      const profiles: Profile[] = Array.from({ length: 21 }, (_, i) => ({
        author: String(i),
        name: 'Member ' + String(i),
        count: 25,
        churn: 25,
        review: false,
        patterns: Object.fromEntries(
          Array.from({ length: 25 }, (_, j) => ['Rule ' + String(j), 1]),
        ),
        signals: Array.from({ length: 25 }, (_, j) => ({
          kind: 'fix',
          source: 'fix' + String(j),
          id: String(j),
          date: '2025-01-01',
        })),
      }))
      const root = document.createElement('div')
      contributorHistory(
        root,
        profiles,
        new Set(profiles.map((p) => p.author)),
        vi.fn(),
        vi.fn(),
      )
      expect(root.querySelectorAll('details')).toHaveLength(20)
      root.querySelectorAll('button')[1]?.click()
      expect(root.querySelectorAll('details')).toHaveLength(1)
      const item = root.querySelector('details')
      assertFixture(item)
      item.open = true
      item.dispatchEvent(new Event('toggle'))
      expect(item.querySelectorAll('tbody tr')).toHaveLength(5)
      item.querySelector<HTMLButtonElement>('.evidence-open')?.click()
      expect(item.querySelectorAll('.evidence-list tbody tr')).toHaveLength(6)
      expect(root.textContent).toContain('fix24')
      item
        .querySelectorAll<HTMLButtonElement>('.evidence-list .pager button')[1]
        ?.click()
      expect(root.textContent).toContain('fix18')
    })
  })
})
