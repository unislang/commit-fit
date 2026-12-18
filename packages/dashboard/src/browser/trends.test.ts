// @vitest-environment jsdom
/** @file Test timeline playback and drill-down. */

import { test, expect, vi } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { timeExplorer } from './trends.js'
const chart = vi.hoisted(() => ({
  resize: vi.fn(),
  setOption: vi.fn(),
  on: vi.fn<(event: string, select: (p: { name: string }) => void) => void>(),
}))
vi.mock('echarts/core', () => ({
  /**
   * Return a chart recorder for trend assertions.
   * @returns Test chart.
   */
  init: () => chart,
  use: vi.fn(),
}))
test('scrubs, plays, zooms and drills to the same commits from the chart and data table', (t) => {
  vi.useFakeTimers()
  t.onTestFinished(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        cb()
      }
      /**
       * Stub resize observation.
       * @returns No observation handle.
       */
      observe() {
        return undefined
      }
    },
  )
  const root = document.createElement('section')
  const open = vi.fn()
  const view = timeExplorer(root, open)
  const rows = ['2024-01-01', '2025-01-01', '2025-02-03', '2025-02-06'].map(
    (date) =>
      analyze({
        id: date,
        name: 'A',
        email: 'a',
        parents: [],
        date,
        subject: 'fix: test',
        files: [],
        message: '',
        diff: '',
      }),
  )
  const selects = root.querySelectorAll('select')
  const [measure, scale, mean, period] = selects
  const range = root.querySelector('input')
  if (!measure || !scale || !mean || !period || !range) throw Error()
  /**
   * Select an option and notify listeners.
   * @param select - Native selector.
   * @param index - Option index.
   */
  function change(select: HTMLSelectElement, index: number) {
    select.selectedIndex = index
    select.dispatchEvent(new Event('change'))
  }
  /**
   * Activate a timeline action.
   * @param label - Button text.
   * @throws If no matching button exists.
   */
  function click(label: string) {
    const item = [...root.querySelectorAll('button')].find((b) =>
      b.textContent.startsWith(label),
    )
    if (!item) throw Error(label)
    item.click()
  }
  for (const row of rows.slice(1))
    row.complexity = { before: 2, after: 4, delta: 2, measured: 1 }
  view.update(rows)
  view.update(rows)
  click('Play')
  vi.advanceTimersByTime(1500)
  click('Pause')
  click('Play')
  vi.advanceTimersByTime(6000)
  expect(period.value).toBe('2025-02')
  click('←')
  click('→')
  range.value = '0'
  range.dispatchEvent(new Event('input'))
  change(period, 2)
  change(measure, 3)
  click('Data table')
  click('Trend')
  const correction = rows[2]
  if (!correction) throw Error()
  correction.complexity = { before: 3, after: 1, delta: -2, measured: 1 }
  change(measure, 0)
  click('Largest offset')
  click('File map')
  click('Trend')
  for (const i of [1, 2, 3, 0]) change(measure, i)
  change(mean, 1)
  change(scale, 0)
  click('Explore months')
  click('Explore days')
  expect(period.value).toBe('2025-02-06')
  click('Data table')
  click('2025-02-03')
  click('Trend')
  click('All dates')
  change(measure, 3)
  chart.on.mock.calls[0]?.[1]({ name: '2025-02-06' })
  chart.on.mock.calls[0]?.[1]({ name: 'absent' })
  click('Open matching')
  expect(open).toHaveBeenCalledWith(expect.any(String), ['2025-02-06'])
  change(measure, -1)
  view.update([])
  expect(root.textContent).toContain('No dated')
})
