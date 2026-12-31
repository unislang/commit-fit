// @vitest-environment jsdom
/** @file Test long path display, search and paging. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { hotspotList, type Group } from './hotspots.js'

describe('hotspots.ts', () => {
  /**
   * Require the first filter action.
   * @param container - Hotspot list.
   * @returns Filter button.
   * @throws When no hotspot is listed.
   */
  function action(container: HTMLElement) {
    const button = container.querySelector('button')
    if (!button) throw Error('Missing hotspot')
    return button
  }

  /**
   * Read the first unabridged path.
   * @param container - Hotspot list.
   * @returns Path text, when full paths are displayed.
   */
  function fullPath(container: HTMLElement) {
    return container.querySelector('.full')?.textContent
  }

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
      expect(action(container).getAttribute('aria-label')).toContain(name)
      action(container).click()
      expect(select).toHaveBeenCalledExactlyOnceWith(name)
      expand.checked = true
      expand.dispatchEvent(new Event('change'))
      expect(fullPath(container)).toBe(name)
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
      expect(groups.at(0)).toStrictEqual(['file0', { flags: 0, total: 1 }])
      expect(status.textContent).toContain('No matching')
      find.value = ''
      find.dispatchEvent(new Event('input'))
      expect(container.textContent).toContain('file')
    })
  })
})
