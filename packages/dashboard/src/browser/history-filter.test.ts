// @vitest-environment jsdom
/** @file Test cooperative filtering and cancellation without relying on machine speed. */

import { test, expect, vi } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { filterHistory } from './history-filter.js'

test('discards superseded scans and publishes only a complete, ordered selection', (t) => {
  vi.useFakeTimers()
  t.onTestFinished(() => {
    vi.useRealTimers()
  })
  const base = analyze({
    id: 'a',
    name: '',
    email: '',
    date: '',
    parents: [],
    subject: '',
    message: '',
    diff: '',
    files: [],
  })
  const rows = Object.freeze(
    Array.from({ length: 4101 }, (_, i) => ({ ...base, id: String(i) })),
  )
  const publish = vi.fn()
  const match = vi.fn(() => true)
  const cancel = filterHistory(rows, match, publish)
  expect(match).toHaveBeenCalledTimes(2048)
  expect(publish).not.toHaveBeenCalled()
  cancel()
  vi.runAllTimers()
  expect(publish).not.toHaveBeenCalled()
  filterHistory(rows, (c) => Number(c.id) % 2048 === 0, publish)
  vi.runAllTimers()
  expect(publish).toHaveBeenCalledExactlyOnceWith([
    rows[0],
    rows[2048],
    rows[4096],
  ])
  const slow = vi
    .spyOn(performance, 'now')
    .mockReturnValueOnce(0)
    .mockReturnValue(20)
  match.mockClear()
  filterHistory(rows.slice(0, 100), match, publish)
  expect(match).toHaveBeenCalledTimes(64)
  slow.mockRestore()
  vi.runAllTimers()
  expect(publish).toHaveBeenLastCalledWith(rows.slice(0, 100))
})
