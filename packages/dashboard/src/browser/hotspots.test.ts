// @vitest-environment jsdom
/** @file Test long path display, search and paging. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { hotspotList, type Group } from './hotspots.js'

describe('hotspots.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('hotspotList', () => {
    it('should distinguish long paths across pages', () => {
      const container = document.createElement('div'),
        status = document.createElement('div')
      const prev = document.createElement('button'),
        next = document.createElement('button')
      const find = document.createElement('input'),
        expand = document.createElement('input')
      const select = vi.fn()
      const render = hotspotList(
        { container, status, prev, next, find, expand },
        select,
      )
      const name =
        'ui/' +
        'very-long/'.repeat(40) +
        'unique/' +
        'component'.repeat(20) +
        '.tsx'
      const groups: Group[] = Array.from({ length: 14 }, (_, i) => [
        'file' + String(i),
        { flags: 0, total: (i % 2) + 1 },
      ])
      render([...groups, [name, { flags: 2, total: 3 }]])
      expect(container.textContent).toContain('…')
      expect(container.textContent).toContain('.tsx')
      expect(
        container.querySelector('button')?.getAttribute('aria-label'),
      ).toContain(name)
      container.querySelector('button')?.click()
      expect(select).toHaveBeenCalledExactlyOnceWith(name)
      expand.checked = true
      expand.dispatchEvent(new Event('change'))
      expect(container.querySelector('.full')?.textContent).toBe(name)
      next.click()
      next.click()
      expect(next.disabled).toBe(true)
      prev.click()
      prev.click()
      expect(prev.disabled).toBe(true)
      find.value = 'UNIQUE'
      find.dispatchEvent(new Event('input'))
      expect(status.textContent).toContain('1 of 1')
      render(Object.freeze(groups))
      expect(groups[0]?.[0]).toBe('file0')
      expect(status.textContent).toContain('No matching')
      find.value = ''
      find.dispatchEvent(new Event('input'))
      expect(container.textContent).toContain('file')
    })
  })
})
