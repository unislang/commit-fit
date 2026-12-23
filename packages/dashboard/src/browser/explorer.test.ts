// @vitest-environment jsdom
/** @file Test heatmap selection and keyboard exploration. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { explorer } from './explorer.js'
import type { Report } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

describe('explorer.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('explorer', () => {
    it('should explore many groups, time windows, empty measures, pins and drills with native controls', () => {
      /**
       * Trigger a simulated layout change.
       */
      let resize: () => void = () => {}
      vi.stubGlobal(
        'ResizeObserver',
        class {
          /** Capture a resize listener without relying on a browser layout engine.
           * @param cb - Callback used to simulate a size change.
           */
          constructor(cb: () => void) {
            resize = cb
          }
          /**
           * Stand in for resize observation.
           * @returns No observation handle.
           */
          observe() {
            return undefined
          }
        },
      )
      const rows = Array.from({ length: 26 }, (_, i) =>
        analyze({
          id: String(i),
          name: 'Ann',
          email: 'a',
          date: '2025-' + String(1 + (i % 12)).padStart(2, '0') + '-02',
          subject: 'fix: something',
          parents: [],
          message: '',
          diff: '',
          files: [
            {
              path: 'dir' + String(i % 13) + '/x.ts',
              added: i === 25 ? 40 : 2,
              deleted: 1,
              binary: false,
            },
          ],
        }),
      )
      const report: Report = {
        repo: 'x',
        provider: 'offline',
        generated: '',
        head: 'x',
        profiles: [],
        commits: rows,
      }
      const select = vi.fn()
      const render = explorer(report, select)
      const root = document.createElement('div')
      document.body.replaceChildren(root)
      render(root, rows)
      render(root, rows)
      /**
       * Locate a fixture explorer action.
       * @param text - Button label.
       * @returns Matching control.
       * @throws If no button matches.
       */
      function button(text: string) {
        const button = [...root.querySelectorAll('button')].find(
          (b) => b.textContent === text,
        )
        assertFixture(button, text)
        return button
      }
      /**
       * Simulate keyboard movement in the grid.
       * @param key - Keyboard key.
       */
      function press(key: string) {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true }),
        )
      }
      const settings = button('Commits by folder')
      settings.click()
      expect(settings.getAttribute('aria-expanded')).toBe('true')
      expect(
        root.querySelector('#map-controls')?.classList.contains('expanded'),
      ).toBe(true)
      settings.click()
      expect(settings.getAttribute('aria-expanded')).toBe('false')
      const start = root.querySelector('tbody button')
      assertFixture(start instanceof HTMLButtonElement)
      start.focus()
      for (const key of [
        'ArrowUp',
        'ArrowDown',
        'ArrowUp',
        'ArrowRight',
        'ArrowLeft',
        'Home',
        'End',
        'Enter',
      ])
        press(key)
      expect(root.contains(document.activeElement)).toBe(true)
      const coloring = root.querySelectorAll('select')[2]
      assertFixture(coloring)
      const firstCell = root.querySelector('td button')
      expect(firstCell?.getAttribute('aria-label')).toContain('Limited history')
      coloring.selectedIndex = 1
      coloring.dispatchEvent(new Event('change'))
      expect(root.querySelector('td button')?.hasAttribute('data-mark')).toBe(
        false,
      )
      button('Pin to compare').click()
      root.querySelector<HTMLButtonElement>('td button')?.click()
      expect(root.querySelector('.inspector')?.textContent).toContain(
        'Change from',
      )
      button('Clear comparison').click()
      button('Pin to compare').click()
      start.click()
      expect(root.querySelector('.inspector')?.textContent).toContain('+1')
      button('Clear comparison').click()
      button('Break down').click()
      button('Open commits').click()
      expect(select).toHaveBeenCalledExactlyOnceWith(
        'dir0/x.ts',
        expect.any(Array),
      )
      button('Back to all groups').click()
      button('Next groups').click()
      button('Next groups').click()
      button('Previous groups').click()
      button('Previous groups').click()
      for (let i = 0; i < 4; i++) button('Earlier').click()
      for (let i = 0; i < 4; i++) button('Later').click()
      const tools = root.querySelectorAll('select')
      const group = tools[0],
        metric = tools[1]
      const search = root.querySelector('input')
      const surface = root.querySelector('.map-surface')
      assertFixture(!(!group || !metric || !search || !surface))
      for (const width of [600, 950, 950]) {
        Object.defineProperty(surface, 'clientWidth', {
          value: width,
          configurable: true,
        })
        resize()
      }
      group.value = 'File'
      group.dispatchEvent(new Event('change'))
      button('Break down').click()
      expect(group.value).toBe('Author')
      button('Back to all groups').click()
      expect(group.value).toBe('File')
      button('Reset map').click()
      metric.value = 'Lines changed'
      metric.dispatchEvent(new Event('change'))
      search.value = 'nothing'
      search.dispatchEvent(new Event('input'))
      expect(root.textContent).toContain('No matching')
      expect(button('Open commits').disabled).toBe(true)
      search.value = 'dir8'
      search.dispatchEvent(new Event('input'))
      expect(root.querySelector('.inspector')?.textContent).toContain('dir8')
      render(
        root,
        rows.map((c) => ({ ...c, name: 'X'.repeat(480) })),
        { title: 'Long names', group: 'Author', metric: 'Commits' },
      )
      expect(root.querySelector('.map-full code')?.textContent).toContain(
        'X'.repeat(480),
      )
      const unlocated = rows.map((c) => ({
        ...c,
        findings: [
          {
            rule: 'Test gap',
            detail: 'No new test',
            severity: 'medium' as const,
          },
        ],
      }))
      render(root, unlocated, {
        title: 'Security',
        group: 'Finding',
        metric: 'Flagged commits',
      })
      button('Break down').click()
      expect(button('Back to all groups').closest('[hidden]')).toBeNull()
      button('Back to all groups').click()
      expect(group.value).toBe('Finding')
      render(root, [], { title: 'QA', group: 'Finding', metric: 'Commits' })
      expect(button('Open commits').disabled).toBe(true)
      vi.unstubAllGlobals()
    })
  })
})
