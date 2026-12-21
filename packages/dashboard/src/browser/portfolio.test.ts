// @vitest-environment jsdom
/** @file Test repository sorting and organization filters. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { showPortfolio } from './portfolio.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('portfolio.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('showPortfolio', () => {
    it('should compare independent organizations and preserves the chosen role in report links', () => {
      const root = document.createElement('section')
      const role = document.createElement('select')
      role.add(new Option('All', ''))
      const r = {
        automation: { workflows: [], dependabot: ['bot.yml'] },
        checks: [
          {
            id: 'older-dependabot-keys',
            title: 'Key dates',
            status: 'review' as const,
            severity: 'medium' as const,
          },
        ],
        owner: 'A',
        key: 'a',
        name: 'service',
        head: 'b',
        last: null,
        commits: 0,
        flagged: 0,
        contributors: 0,
        lines: 0,
        limited: false,
      }
      showPortfolio(root, role, {
        generated: 'now',
        repositories: [
          r,
          {
            ...r,
            owner: 'B',
            grade: {
              letter: 'C',
              confidence: 'Moderate',
              version: 1,
              windowDays: 90,
            },
            branch: 'main',
            healthChange: {
              previousHead: 'tip',
              previousScan: '2025-02-01',
              changes: [],
            },
            automation: { workflows: [], dependabot: [] },
            key: 'b',
            lines: 34,
            flagged: 2,
            commits: 4,
            last: '2024-02-01',
            limited: true,
          },
          { ...r, name: 'cli', last: '2025-02-09' },
          { ...r, owner: 'C', name: 'untouched' },
        ],
      })
      expect(root.textContent).toContain('Grade · C · Moderate confidence')
      const [owner, sort, focus] = root.querySelectorAll('select')
      const search = root.querySelector('input')
      assertFixture(!(!focus || !sort || !owner || !search))
      /**
       * Choose a native portfolio option and emit change.
       * @param target - Select control.
       * @param n - Option index.
       */
      const select = (target: HTMLSelectElement, n: number) => {
        target.selectedIndex = n
        target.dispatchEvent(new Event('input'))
      }
      expect(root.querySelector('a')?.textContent).toBe('B/service')
      for (const i of [1, 2, 3, 4]) select(sort, i)
      for (const i of [1, 2, 3, 4, 5, 0]) select(focus, i)
      select(role, 2)
      expect(root.querySelector('a')?.href).toContain('/b/index.html#reports/2')
      select(owner, 1)
      search.value = 'service'
      search.dispatchEvent(new Event('input'))
      expect(root.querySelectorAll('article')).toHaveLength(1)
      expect(root.querySelector('a')?.textContent).toBe('A/service')
      expect(root.querySelector('.portfolio-totals dd')?.textContent).toBe('1')
      search.value = 'unknown'
      search.dispatchEvent(new Event('input'))
      expect(root.textContent).toContain('No matching')
      location.hash = '#reports/3'
      const long = document.createElement('section')
      const picker = document.createElement('select')
      showPortfolio(long, picker, {
        generated: 'now',
        repositories: Array.from({ length: 15 }, (_, i) => ({
          ...r,
          name: String(i),
        })),
      })
      expect(picker.value).toBe('#reports/3')
      expect(long.querySelectorAll('article')).toHaveLength(12)
      long.querySelectorAll('button')[1]?.click()
      expect(long.querySelectorAll('article')).toHaveLength(3)
      location.hash = ''
    })
  })
})
