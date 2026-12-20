// @vitest-environment jsdom
/** @file Verify drill-down and reset do not mutate a shared report. */
import { readFileSync } from 'node:fs'
import { test, vi, expect } from 'vitest'
import { selection } from './selection.js'
test('clears a focused revision on reset and cancels pending reads', () => {
  document.documentElement.innerHTML = readFileSync(
    'packages/dashboard/src/browser/index.html',
    'utf8',
  ).replace('__APP_CSS__', '')
  const cancel = vi.fn(),
    publish = vi.fn()
  const query = selection(
    {
      repo: 'x',
      head: 'r',
      commits: [],
      profiles: [],
      generated: 'now',
      provider: 'offline',
    },
    publish,
    cancel,
  )
  query.drill('single', ['x'])
  expect(query.focused()).toBe(true)
  query.reset()
  expect(query.focused()).toBe(false)
  expect(cancel).toHaveBeenCalledOnce()
  expect(publish).toHaveBeenCalledWith([])
  const languages = document.querySelector('#language')
  if (!(languages instanceof HTMLSelectElement))
    throw Error('Missing language filter')
  languages.add(new Option('TypeScript', 'TypeScript'))
  query.filter('Language', 'TypeScript')
  expect(query.fileScope()).toEqual({ project: '', language: 'TypeScript' })
  query.reset()
  expect(query.fileScope().language).toBe('')
})
test('relocates the active author control on compact displays without clearing its selection', (t) => {
  document.documentElement.innerHTML = readFileSync(
    'packages/dashboard/src/browser/index.html',
    'utf8',
  ).replace('__APP_CSS__', '')
  const viewport = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', () => viewport)
  t.onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  const state = selection(
    {
      repo: 'local',
      head: 'tip',
      commits: [],
      profiles: [],
      generated: '',
      provider: 'offline',
    },
    vi.fn(),
    vi.fn(),
  )
  const author = document.querySelector('#author')
  const toggle = document.querySelector('#advanced')
  if (
    !(author instanceof HTMLSelectElement) ||
    !(toggle instanceof HTMLButtonElement)
  )
    throw Error('Expected filters')
  author.add(new Option('Ava', 'ava'))
  author.value = 'ava'
  state.update()
  author.focus()
  viewport.matches = true
  viewport.dispatchEvent(new Event('change'))
  expect(author.closest('#scope')).not.toBeNull()
  expect(document.activeElement).toBe(author)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  toggle.focus()
  toggle.click()
  expect(document.querySelector('#chips')?.textContent).toContain('ava')
  expect(author.value).toBe('ava')
  viewport.matches = false
  viewport.dispatchEvent(new Event('change'))
  expect(author.closest('#scope')).toBeNull()
  expect(document.querySelectorAll('#author')).toHaveLength(1)
  expect(author.value).toBe('ava')
  viewport.matches = true
  viewport.dispatchEvent(new Event('change'))
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  state.showRoleFilters(true)
  state.showRoleFilters(true)
  expect(author.closest('#scope')).toBeNull()
  state.showRoleFilters(false)
  expect(author.closest('#scope')).not.toBeNull()
})
