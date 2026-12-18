// @vitest-environment jsdom
/** @file Verify lazy detail creation, evidence association, focus and append-only pagination. */

import { test, expect, vi } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { changeLog } from './change-log.js'
import { changeFiles } from './change-files.js'

vi.mock('./change-files.js', () => ({ changeFiles: vi.fn() }))

test('keeps open rows and focuses the first new summary without mixing evidence across commits', () => {
  const log = document.createElement('div')
  const more = document.createElement('button')
  document.body.replaceChildren(log, more)
  const rows = Object.freeze(
    Array.from({ length: 52 }, (_, i) =>
      analyze({
        id: String(i),
        date: '2026-01-01',
        parents: [],
        subject: 'update ' + String(i),
        message: '',
        email: 'author@example.org',
        name: 'Author',
        files: [],
        diff: '',
      }),
    ),
  )
  const event = {
    commit: '51',
    kind: 'task' as const,
    source: 'test',
    status: 'done',
    date: '2026-01-01T00:00:00Z',
  }
  const draw = changeLog(
    log,
    more,
    [
      { ...event, label: 'first event' },
      { ...event, label: 'second event' },
      { ...event, commit: '50', label: 'unrelated' },
    ],
    String,
  )
  draw(rows, false)
  expect(more.hidden).toBe(false)
  expect(log.children).toHaveLength(50)
  expect(changeFiles).not.toHaveBeenCalled()
  const first = log.querySelector('details')
  if (!first) throw Error('Missing summary')
  first.open = true
  first.dispatchEvent(new Event('toggle'))
  first.dispatchEvent(new Event('toggle'))
  expect(changeFiles).toHaveBeenCalledOnce()
  expect(first.textContent).toContain('first event')
  expect(first.textContent).toContain('second event')
  expect(first.textContent).not.toContain('unrelated')
  more.click()
  expect(log.children).toHaveLength(52)
  expect(log.firstChild).toBe(first)
  expect(first.open).toBe(true)
  expect(document.activeElement).toBe(
    log.children[50]?.querySelector('summary'),
  )
  expect(document.activeElement?.textContent).toContain('update 1')
  expect(more.hidden).toBe(true)
  draw(
    rows.slice(0, 1).map((c) => ({
      ...c,
      complexity: { before: 0, after: 53, delta: 53, measured: 1 },
      baseline: { findings: [] },
    })),
    true,
  )
  expect(log.querySelector('details')?.open).toBe(true)
  log.querySelector('details')?.dispatchEvent(new Event('toggle'))
  expect(log.textContent).toContain('Baseline CC 53')
  expect(log.textContent).toContain('baseline 53')
  draw([], false)
  expect(log.textContent).toContain('No changes')
  expect(more.hidden).toBe(true)
})
