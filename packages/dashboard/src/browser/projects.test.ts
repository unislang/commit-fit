// @vitest-environment jsdom
/** @file Verify project search before pagination and recovery. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { projects } from './projects.js'
import { ok as assertFixture } from 'node:assert/strict'
describe('projects.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('projects', () => {
    it('should search every project before resetting the page and retaining the right drill-down', () => {
      const root = document.createElement('div')
      const select = vi.fn()
      const inventory = Array.from({ length: 31 }, (_, i) => ({
        root: 'project-' + String(i),
        ecosystems: [],
        managers: [],
        tools: [],
        libraries: ['lib-' + String(i)],
        unparsed: [],
        manifests: [],
      }))
      projects(
        root,
        {
          repo: 'example',
          head: 'tip',
          provider: 'offline',
          generated: 'now',
          profiles: [],
          projects: inventory,
          commits: [],
        },
        select,
      )
      expect(root.querySelectorAll('article')).toHaveLength(12)
      const field = root.querySelector<HTMLInputElement>('input[type="search"]')
      assertFixture(field, 'Missing search')
      root.querySelectorAll<HTMLButtonElement>('.pager button')[1]?.click()
      expect(root.querySelector('h2')?.textContent).toBe('project-12')
      field.value = 'lib-30'
      field.dispatchEvent(new Event('input'))
      expect(root.querySelectorAll('article')).toHaveLength(1)
      expect(root.querySelector('h2')?.textContent).toBe('project-30')
      field.value = ''
      field.dispatchEvent(new Event('input'))
      expect(root.querySelector('h2')?.textContent).toBe('project-0')
      field.value = 'unmatched'
      field.dispatchEvent(new Event('input'))
      expect(root.textContent).toContain('No matching projects')
      root.querySelector<HTMLButtonElement>('.empty-state button')?.click()
      expect(field.value).toBe('')
      expect(root.querySelectorAll('article')).toHaveLength(12)
    })
  })
})
