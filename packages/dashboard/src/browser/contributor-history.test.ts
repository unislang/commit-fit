// @vitest-environment jsdom
/** @file Test contributor summaries and linked follow-ups. */

import { test, expect, vi } from 'vitest'
import { contributorHistory } from './contributor-history.js'
import type { Profile } from '@commit-fit/domain'

test('aligns counts with both sides of every follow-up and filters the right author', () => {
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
  for (const b of root.querySelectorAll('button')) b.click()
  expect(filter.mock.calls).toEqual([['ada'], ['pat']])
  expect(open.mock.calls).toEqual([['0123456789a'], ['abcdef01234']])
})
