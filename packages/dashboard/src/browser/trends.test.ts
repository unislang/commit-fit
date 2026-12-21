// @vitest-environment jsdom
/** @file Test timeline playback and drill-down. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'

describe('trends.ts', async () => {
  const chart = {
    resize: vi.fn(),
    setOption: vi.fn(),
    on: vi.fn<(event: string, select: (p: { name: string }) => void) => void>(),
  }

  vi.doMock('echarts/core', () => ({
    /**
     * Return a chart recorder for trend assertions.
     * @returns Test chart.
     */
    init: () => chart,
    use: vi.fn(),
  }))

  const { timeExplorer } = await import('./trends.js')

  afterAll(() => {
    vi.doUnmock('echarts/core')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('timeExplorer', () => {
    it('should navigate the same commits with scrub, playback and zoom', (t) => {
      vi.useFakeTimers()
      t.onTestFinished(() => {
        vi.useRealTimers()
        vi.unstubAllGlobals()
      })
      vi.stubGlobal(
        'ResizeObserver',
        class {
          /** Capture a resize listener without relying on a browser layout engine.
           * @param cb - Callback used to simulate a size change.
           */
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
      const motion = { matches: true }
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(motion))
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
      assertFixture(!(!measure || !scale || !mean || !period || !range))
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
        assertFixture(item, label)
        item.click()
      }
      for (const row of rows.slice(1))
        row.complexity = { before: 2, after: 4, delta: 2, measured: 1 }
      view.update(rows)
      expect(chart.setOption).toHaveBeenLastCalledWith(
        expect.objectContaining({ animation: false }),
        { notMerge: true },
      )
      click('←')
      expect(chart.setOption).toHaveBeenLastCalledWith(
        expect.objectContaining({ animation: true }),
        { notMerge: false },
      )
      motion.matches = false
      click('→')
      expect(chart.setOption).toHaveBeenLastCalledWith(
        expect.objectContaining({ animation: false }),
        { notMerge: true },
      )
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
      expect(root.querySelector('.time-snapshot')?.textContent).toContain(
        '2025-02',
      )
      change(measure, 3)
      const heading = root.querySelector<HTMLElement>('.time-heading')
      assertFixture(heading, 'Missing timeline heading')
      const scroll = vi.fn()
      heading.scrollIntoView = scroll
      vi.spyOn(heading, 'getBoundingClientRect').mockReturnValueOnce(
        new DOMRect(0, window.innerHeight, 200, 48),
      )
      click('Data table')
      expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start' })
      click('Trend')
      const correction = rows[2]
      assertFixture(correction)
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
      expect(open).toHaveBeenCalledExactlyOnceWith(expect.any(String), [
        '2025-02-06',
      ])
      change(measure, -1)
      const dates = Array.from({ length: 251 }, (_, i) => {
        const date = new Date(Date.UTC(2020, 0, i + 1))
          .toISOString()
          .slice(0, 10)
        return { ...correction, id: date, date }
      })
      view.update(dates)
      click('Data table')
      expect(period.options).toHaveLength(120)
      expect(root.querySelectorAll('.inventory-table tbody tr')).toHaveLength(
        120,
      )
      expect(range.max).toBe('250')
      range.value = '10'
      range.dispatchEvent(new Event('input'))
      expect(period.options).toHaveLength(11)
      expect(period.value).toBe(dates[10]?.date)
      click('→')
      expect(period.selectedIndex).toBe(0)
      change(period, 5)
      expect(range.value).toBe('16')
      click(String(dates[12]?.date))
      expect(range.value).toBe('12')
      click('Trend')
      chart.on.mock.calls[0]?.[1]({ name: String(dates[29]?.date) })
      expect(range.value).toBe('29')
      view.update([])
      expect(root.textContent).toContain('No dated')
    })
  })
})
