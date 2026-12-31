// @vitest-environment jsdom
/** @file Test that the story panels share one selection and one period. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { Commit } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

describe('story.ts', async () => {
  type Click = (params: { name: string }) => void
  type Options = { series: { markLine?: { data: unknown[] } }[] }
  const clicks = new Map<string, Click>()
  const drawn = new Map<string, Options>()

  vi.doMock('echarts/core', () => ({
    use: vi.fn(),
    /**
     * Bind a fake chart to its host.
     * @param host - Chart container.
     * @returns Chart adapter keyed by the host.
     */
    init: (host: HTMLElement) => ({
      resize: vi.fn(),
      /**
       * Capture a chart listener.
       * @param _event - Event name.
       * @param listener - Click listener.
       */
      on: (_event: string, listener: Click) => {
        clicks.set(host.id || host.className, listener)
      },
      /**
       * Record the latest options.
       * @param options - Chart configuration.
       */
      setOption: (options: Options) => {
        drawn.set(host.id || host.className, options)
      },
    }),
  }))

  const { story } = await import('./story.js')

  /**
   * Describe one measured file change.
   * @param before - Complexity before the change.
   * @param after - Complexity after the change.
   * @returns File fixture.
   */
  const file = (before: number, after: number) => ({
    path: 'src/a.ts',
    added: 5,
    deleted: 0,
    binary: false,
    ranges: [],
    folder: 'src',
    area: 'src',
    complexity: { before, after, delta: after - before, functions: [] },
  })
  /**
   * Create a dated revision that changes one measured file.
   * @param id - Revision identifier.
   * @param date - Author date.
   * @param before - Complexity before the change.
   * @param after - Complexity after the change.
   * @returns Commit fixture.
   */
  const commit = (
    id: string,
    date: string,
    before: number,
    after: number,
  ): Commit => ({
    id,
    date,
    files: [file(before, after)],
    name: 'A',
    email: 'a',
    parents: [],
    subject: 's',
    type: 'feat',
    title: 't',
    scope: '',
    summary: '',
    added: 5,
    deleted: 0,
    author: 'a',
    feature: '',
    reviewed: 'rules',
    findings: [],
    links: [],
    complexity: { before, after, delta: after - before, measured: 1 },
  })
  const rows = [
    commit('c1', '2025-01-05', 0, 2),
    commit('c2', '2025-01-06', 2, 9),
    commit('c3', '2025-01-07', 9, 3),
  ]
  /**
   * Read the text of an element in the story markup.
   * @param selector - CSS selector of the element.
   * @returns Its text, or undefined when it is absent.
   */
  const text = (selector: string) =>
    document.querySelector(selector)?.textContent
  /**
   * Read which concern the chooser marks as followed.
   * @returns Concern identifier, or undefined when none is pressed.
   */
  const followed = () =>
    document
      .querySelector('#lens [aria-pressed=true]')
      ?.getAttribute('data-concern')
  /**
   * Activate an element in the story markup.
   * @param selector - CSS selector of the element.
   * @throws If no element matches.
   */
  const press = (selector: string) => {
    const target = document.querySelector<HTMLElement>(selector)
    assertFixture(target, 'Missing ' + selector)
    target.click()
  }
  /**
   * Select a period as a pointer click on the growth chart would.
   * @param name - Category label of the clicked point.
   * @throws If the chart never registered a click listener.
   */
  const plotClick = (name: string) => {
    const listener = clicks.get('growth-plot')
    assertFixture(listener, 'Missing growth chart listener')
    listener({ name })
  }
  /**
   * Read the period markers drawn on the first growth series.
   * @returns Marker data, or undefined when no marker is drawn.
   * @throws If the growth chart was never drawn.
   */
  const marks = () => {
    const first = drawn.get('growth-plot')?.series.at(0)
    assertFixture(first, 'Missing growth chart series')
    return first.markLine?.data
  }
  /**
   * Read the period shown by the codebase map.
   * @returns Period label.
   */
  const when = () => text('.cb-when b')

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  afterAll(() => {
    vi.doUnmock('echarts/core')
    vi.resetModules()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    clicks.clear()
    drawn.clear()
    vi.stubGlobal(
      'ResizeObserver',
      class {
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
      '<div id="vitals"></div><div id="lens"></div>' +
      '<h2 id="growth-title"></h2><small id="growth-method"></small>' +
      '<button id="growth-toggle"></button>' +
      '<p id="growth-headline"></p><small id="growth-detail"></small>' +
      '<button id="growth-peak" hidden></button><div id="growth-plot"></div>' +
      '<div id="growth-data" hidden></div>' +
      '<article id="codebase"><div id="codebase-map"></div></article>'
  })
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  describe('story', () => {
    it('should fail clearly without the story markup', () => {
      document.body.replaceChildren()

      expect(() => story(vi.fn())).toThrow('Missing element #codebase-map')
    })

    it('should draw every panel for the selection on a daily scale', () => {
      story(vi.fn())(rows)

      expect(document.querySelectorAll('#vitals .vital')).toHaveLength(5)
      expect(followed()).toBe('complexity')
      expect(text('#growth-headline')).toBe(
        'Complexity grew by +3 from 2025-01-05 to 2025-01-07',
      )
      expect(when()).toBe('2025-01-07')
      expect(marks()).toEqual([{ xAxis: '2025-01-07' }])
    })

    it('should move the map from the chart and reveal it from the headline', () => {
      const scroll = vi.fn()
      HTMLElement.prototype.scrollIntoView = scroll
      story(vi.fn())(rows)

      plotClick('2025-01-05')
      expect(when()).toBe('2025-01-05')
      expect(scroll).toHaveBeenCalledTimes(0)
      press('#growth-peak')

      expect(when()).toBe('2025-01-06')
      expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start' })
      expect(document.activeElement).toHaveProperty('id', 'codebase')
      expect(marks()).toEqual([{ xAxis: '2025-01-06' }])
    })

    it('should follow another concern on the chart and the map, keeping the period', () => {
      const show = story(vi.fn())
      show(rows)
      plotClick('2025-01-06')

      press('#lens [data-concern=churn]')

      expect(text('#growth-title')).toBe('Change volume over time')
      expect(text('#growth-headline')).toBe(
        '15 lines changed from 2025-01-05 to 2025-01-07',
      )
      expect(followed()).toBe('churn')
      expect(when()).toBe('2025-01-06')
      expect(text('.cb-followed')).toMatch(/Lines changed\s+10/)
      show(rows.slice(0, 1))
      expect(text('#growth-headline')).toBe('5 lines changed in 2025-01-05')
    })

    it('should open evidence through the shared callback', () => {
      const open = vi.fn()
      story(open)(rows)

      press('.cb-open')

      expect(open).toHaveBeenCalledExactlyOnceWith('Repository · 2025-01-07', [
        'c3',
      ])
    })
  })
})
