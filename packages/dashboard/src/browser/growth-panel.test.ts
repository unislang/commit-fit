// @vitest-environment jsdom
/** @file Test the complexity trajectory panel bindings. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { ConcernTotal } from '@commit-fit/reporting'

describe('growth-panel.ts', async () => {
  type Click = (params: { name: string }) => void
  const chart = {
    resize: vi.fn(),
    setOption: vi.fn(),
    on: vi.fn<(event: string, listener: Click) => void>(),
  }
  const resizers: (() => void)[] = []

  vi.doMock('echarts/core', () => ({
    /**
     * Create a controllable chart.
     * @returns Chart adapter.
     */
    init: () => chart,
    use: vi.fn(),
  }))

  const { growthPanel } = await import('./growth-panel.js')

  /**
   * Build one period total.
   * @param date - Period label.
   * @param level - Measured level at the close of the period.
   * @param added - Complexity added in the period.
   * @returns Total fixture.
   */
  const total = (date: string, level: number, added: number): ConcernTotal => ({
    date,
    level,
    added,
    removed: 0,
    commits: ['a'],
  })
  const totals = [total('2025-01', 10, 0), total('2025-02', 25, 15)]
  /**
   * Read text from a panel element.
   * @param selector - CSS selector.
   * @returns Text content.
   */
  const read = (selector: string) =>
    document.querySelector(selector)?.textContent
  /**
   * Read the accessible name of a panel control.
   * @param selector - CSS selector.
   * @returns Label, when the control exists.
   */
  const label = (selector: string) =>
    document.querySelector(selector)?.getAttribute('aria-label')
  /**
   * Read whether a panel element is concealed.
   * @param selector - CSS selector.
   * @returns Hidden state, when the element exists.
   */
  const concealed = (selector: string) =>
    document.querySelector<HTMLElement>(selector)?.hidden
  /**
   * Simulate choosing a point on the chart.
   * @param name - Period label of the point.
   */
  const choose = (name: string) => {
    chart.on.mock.calls[0]?.[1]({ name })
  }
  /**
   * Click a panel control.
   * @param selector - CSS selector.
   */
  const press = (selector: string) => {
    document.querySelector<HTMLElement>(selector)?.click()
  }

  afterAll(() => {
    vi.doUnmock('echarts/core')
    vi.resetModules()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    resizers.length = 0
    vi.stubGlobal(
      'ResizeObserver',
      class {
        /**
         * Capture the resize listener.
         * @param listener - Callback run on a size change.
         */
        constructor(listener: () => void) {
          resizers.push(listener)
        }
        /**
         * Stand in for browser resize observation.
         * @returns No observation handle.
         */
        observe() {
          return undefined
        }
      },
    )
    document.body.innerHTML =
      '<h2 id="growth-title"></h2><small id="growth-method"></small>' +
      '<button id="growth-toggle"></button><p id="growth-headline"></p>' +
      '<small id="growth-detail"></small><button id="growth-peak" hidden></button>' +
      '<div id="growth-plot"></div><div id="growth-data" hidden></div>'
  })
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  describe('growthPanel', () => {
    it('should fail clearly without its markup', () => {
      document.body.replaceChildren()

      expect(() => growthPanel(vi.fn())).toThrow('Missing element #growth-plot')
    })

    it('should state the headline and plot the totals', () => {
      const panel = growthPanel(vi.fn())

      panel.update(totals, 'complexity')

      expect(read('#growth-title')).toBe('Complexity over time')
      expect(label('#growth-toggle')).toBe('View data for Complexity over time')
      expect(read('#growth-method')).toMatch(
        /^The line adds up measured complexity changes.* Select a point to move the codebase map to that period.$/,
      )
      expect(read('#growth-headline')).toBe(
        'Complexity grew by +15 from 2025-01 to 2025-02',
      )
      expect(read('#growth-detail')).toBe(
        'Largest increase: 2025-02 (+15) · Measured level now 25',
      )
      expect(concealed('#growth-peak')).toBe(false)
      expect(chart.setOption).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ aria: { enabled: true } }),
        true,
      )
      resizers[0]?.()
      expect(chart.resize).toHaveBeenCalledTimes(1)
    })

    it('should publish a period chosen on the chart, the table or the headline', () => {
      const select = vi.fn()
      const panel = growthPanel(select)
      panel.update(totals, 'complexity')

      choose('2025-01')
      choose('unknown')
      press('#growth-toggle')
      panel.update(totals, 'churn')
      expect(label('#growth-toggle')).toBe(
        'View chart for Change volume over time',
      )
      press('#growth-data button')
      press('#growth-peak')

      expect(select.mock.calls).toEqual([
        [0, false],
        [0, false],
        [1, true],
      ])
      expect(read('#growth-data tbody tr:last-child')).toBe('2025-02+15+150251')
    })

    it('should retitle and redraw for another concern', () => {
      const panel = growthPanel(vi.fn())
      const counted = [
        { date: '2025-01', added: 3, removed: 0, level: null, commits: ['a'] },
      ]

      panel.update(counted, 'findings')

      expect(read('#growth-title')).toBe('Review findings over time')
      expect(read('#growth-headline')).toBe('3 review findings in 2025-01')
      expect(read('#growth-method')).toContain('findings tied to a file')
      expect(chart.setOption).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          title: [
            expect.objectContaining({ text: 'Total so far' }),
            expect.objectContaining({ text: 'Each period' }),
          ],
        }),
        true,
      )
    })

    it('should hide the peak action when nothing grew and redraw only new marks', () => {
      const panel = growthPanel(vi.fn())
      panel.update([total('2025-01', 10, 0)], 'complexity')

      panel.mark(0)
      panel.mark(0)

      expect(concealed('#growth-peak')).toBe(true)
      expect(chart.setOption).toHaveBeenCalledTimes(2)
    })
  })
})
