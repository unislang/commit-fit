// @vitest-environment jsdom
/** @file Verify aggregate-first evidence navigation for long and incomplete histories. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { evidenceBrowser } from './evidence-browser.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('evidence-browser.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('evidenceBrowser', () => {
    it('should explain an empty group and pluralize the next action', () => {
      const root = document.createElement('div')
      const draw = vi.fn()
      const groups = {
        unit: 'records',
        positive: 'Yes',
        negative: 'No',
        match: vi.fn().mockReturnValue(true),
      } as const
      evidenceBrowser(root, [], groups, draw)
      expect(root.querySelector('button')?.textContent).toBe('View 0 changes')
      expect(root.textContent).toContain('No changes in this group.')
      root.replaceChildren()
      const row = { date: '2025-01-05' }
      evidenceBrowser(root, [row], groups, draw)
      expect(root.querySelector('button')?.textContent).toBe('View 1 change')
      expect(
        root
          .querySelector('.evidence-periods button')
          ?.getAttribute('aria-label'),
      ).toBe('2025-01 · 1 record')
      expect(groups.match).toHaveBeenCalledExactlyOnceWith(row)
      expect(draw).toHaveBeenCalledTimes(0)
    })
    it('should bound the plot and the rows across year, month, type and empty groups', () => {
      const root = document.createElement('div')
      const data = Array.from({ length: 10000 }, (_, i) => ({
        date: String(2000 + (i % 20)) + '-02-02',
        match: i % 2 === 0,
      }))
      data.push({ date: 'unknown', match: false })
      evidenceBrowser(
        root,
        data,
        {
          unit: 'records',
          positive: 'Yes',
          negative: 'No',
          /**
           * Identify observations in the first outcome group.
           * @param item - Individual evidence record.
           * @returns Whether the first outcome applies.
           */
          match: (item) => item.match,
        },
        (target, rows) => {
          for (const r of rows) {
            const t = document.createElement('time')
            t.textContent = r.date
            target.append(t)
          }
        },
      )
      const open = root.querySelector<HTMLButtonElement>('.evidence-open')
      const [group, year] = root.querySelectorAll('select')
      assertFixture(!(!open || !group || !year))
      expect(root.querySelectorAll('time')).toHaveLength(0)
      expect(root.querySelectorAll('.evidence-periods button')).toHaveLength(12)
      root
        .querySelectorAll<HTMLButtonElement>('.evidence-periods button')[0]
        ?.click()
      expect(year.value).not.toBe('')
      root.querySelector<HTMLButtonElement>('.evidence-periods button')?.click()
      expect(root.querySelectorAll('time')).toHaveLength(6)
      expect(root.querySelector('.evidence-list')?.textContent).toContain(
        'of 500',
      )
      root.querySelector<HTMLButtonElement>('.evidence-periods button')?.click()
      open.click()
      expect(root.querySelectorAll('time')).toHaveLength(0)
      year.value = 'N/A'
      year.dispatchEvent(new Event('change'))
      group.selectedIndex = 1
      group.dispatchEvent(new Event('change'))
      expect(open.disabled).toBe(true)
      group.selectedIndex = 2
      group.dispatchEvent(new Event('change'))
      expect(root.querySelectorAll('time')).toHaveLength(1)
      year.value = ''
      year.dispatchEvent(new Event('change'))
      open.click()
      expect(root.querySelectorAll('time')).toHaveLength(6)
    })
  })
})
