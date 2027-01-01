// @vitest-environment jsdom
/** @file Verify project search before pagination and recovery. */
import { describe, it, expect, vi } from 'vitest'
import { projects } from './projects.js'
import { ok as assertFixture } from 'node:assert/strict'
import { bareProject, emptyReport } from '../report.fixtures.js'
describe('projects.ts', () => {
  describe('projects', () => {
    it('should search every project before resetting the page and retaining the right drill-down', () => {
      const root = document.createElement('div')
      const select = vi.fn()
      const inventory = Array.from({ length: 31 }, (_, i) =>
        bareProject('project-' + String(i), {
          libraries: ['lib-' + String(i)],
        }),
      )
      projects(root, emptyReport({ head: 'tip', projects: inventory }), select)
      expect(root.querySelectorAll('article')).toHaveLength(12)
      const field = root.querySelector<HTMLInputElement>('input[type="search"]')
      assertFixture(field, 'Missing search')
      /**
       * Find a rendered project element.
       * @param selector - CSS selector for the element.
       * @param index - Position among the matches.
       * @returns The matching element.
       * @throws When the element is missing.
       */
      const find = (selector: string, index = 0) => {
        const node = root.querySelectorAll<HTMLElement>(selector)[index]
        assertFixture(node, 'Missing ' + selector)
        return node
      }
      find('.pager button', 1).click()
      expect(find('h2').textContent).toBe('project-12')
      field.value = 'lib-30'
      field.dispatchEvent(new Event('input'))
      expect(root.querySelectorAll('article')).toHaveLength(1)
      expect(find('h2').textContent).toBe('project-30')
      field.value = ''
      field.dispatchEvent(new Event('input'))
      expect(find('h2').textContent).toBe('project-0')
      field.value = 'unmatched'
      field.dispatchEvent(new Event('input'))
      expect(root.textContent).toContain('No matching projects')
      find('.empty-state button').click()
      expect(field.value).toBe('')
      expect(root.querySelectorAll('article')).toHaveLength(12)
    })
  })
})
