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
