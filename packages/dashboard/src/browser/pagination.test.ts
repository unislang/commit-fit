// @vitest-environment jsdom
/** @file Verify page boundaries, direct navigation and focus on short and long selections. */

import { test, expect, vi } from 'vitest'
import { paginate, pages } from './pagination.js'

test('replaces pages, restores invalid jumps and resets on a new snapshot', () => {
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
  if (!prev || !next || !jump) throw Error('Missing page controls')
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

test('a long list replaces rows and a short one needs no controls', () => {
  const root = document.createElement('div')
  const render = vi.fn()
  pages(root, ['a'], 'items', render)
  expect(render).toHaveBeenCalledWith(root, 'a')
  pages(
    root,
    Array.from({ length: 21 }, (_, i) => i),
    'items',
    (node, n) => {
      node.append(String(n))
    },
  )
  expect(root.lastElementChild?.childNodes).toHaveLength(20)
  root.querySelectorAll('button')[1]?.click()
  expect(root.lastElementChild?.textContent).toBe('20')
})
