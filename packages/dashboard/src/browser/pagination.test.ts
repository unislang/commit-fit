// @vitest-environment jsdom
/** @file Verify page boundaries, direct navigation and focus on short and long selections. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { paginate, pages } from './pagination.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('pagination.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('paginate', () => {
    it('should replace pages, restore invalid jumps and reset on a new snapshot', () => {
      const host = document.createElement('div')
      document.body.replaceChildren(host)
      const render = vi.fn()
      const rows = Object.freeze([1, 2, 3, 4, 5])
      expect(() => {
        paginate(host, rows, 'items', { size: 0 }, render)
      }).toThrow(RangeError)
      expect(() => {
        paginate(host, rows, 'items', { size: 1.5 }, render)
      }).toThrow(RangeError)
      paginate(host, rows, 'items', { size: 2, recent: true }, render)
      expect(render).toHaveBeenLastCalledWith([4, 5], 3)
      const [prev, next] = host.querySelectorAll('button')
      const jump = host.querySelector('input')
      assertFixture(prev, 'Missing previous page control')
      assertFixture(next, 'Missing next page control')
      assertFixture(jump, 'Missing page number control')
      prev.click()
      expect(render).toHaveBeenLastCalledWith([2, 3], 1)
      prev.click()
      expect(render).toHaveBeenLastCalledWith([1], 0)
      expect(document.activeElement).toBe(next)
      next.click()
      next.click()
      expect(document.activeElement).toBe(prev)
      jump.value = '2'
      jump.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
      expect(render).toHaveBeenLastCalledWith([4, 5], 3)
      jump.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
      expect(render).toHaveBeenLastCalledWith([2, 3], 1)
      const draws = render.mock.calls.length
      for (const value of ['2', '', '0', '6', '1.5']) {
        jump.value = value
        jump.dispatchEvent(new Event('change'))
        expect(jump.value).toBe('2')
      }
      expect(render.mock.calls.length).toBe(draws)
      paginate(host, rows, 'items', { size: 2 }, render)
      expect(render).toHaveBeenLastCalledWith([1, 2], 0)
      paginate(host, [], 'items', { size: 2 }, render)
      expect(render).toHaveBeenLastCalledWith([], 0)
      expect(host.childElementCount).toBe(0)
      expect(host.hidden).toBe(true)
    })
  })

  describe('pages', () => {
    it('should replace long lists and omit controls for short lists', () => {
      const root = document.createElement('div')
      const render = vi.fn()
      pages(root, ['a'], 'items', render)
      expect(render).toHaveBeenCalledExactlyOnceWith(root, 'a')
      pages(
        root,
        Array.from({ length: 21 }, (_, i) => i),
        'items',
        (node, n) => {
          node.append(String(n))
        },
      )
      const list = root.lastElementChild
      const next = root.querySelectorAll('button')[1]
      assertFixture(list, 'Missing paged list')
      assertFixture(next, 'Missing next page control')
      expect(list.childNodes).toHaveLength(20)
      next.click()
      expect(list.textContent).toBe('20')
    })
  })
})
