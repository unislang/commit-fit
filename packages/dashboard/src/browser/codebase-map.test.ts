// @vitest-environment jsdom
/** @file Test codebase map state, playback and drill-down. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { ok as assertFixture } from 'node:assert/strict'
import type { ChangedFile, Commit } from '@commit-fit/domain'
import { codebaseHistory } from '@commit-fit/reporting'
import { requiredWithin as found } from './element.js'

describe('codebase-map.ts', async () => {
  type Click = (params: { name: string }) => void
  type Drawn = { series: { data: { id: string }[] }[] }
  const chart = {
    resize: vi.fn(),
    setOption: vi.fn<(options: Drawn) => void>(),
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

  const { codebaseMap, folderSummary, mapModel, rankLimit, tileLimit } =
    await import('./codebase-map.js')

  /**
   * Describe one changed path.
   * @param path - Repository-relative path.
   * @param added - Lines added.
   * @param after - Complexity after the change, when measured.
   * @returns Changed file fixture.
   */
  const file = (path: string, added: number, after?: number): ChangedFile => ({
    path,
    added,
    deleted: 0,
    binary: false,
    ranges: [],
    folder: 'src',
    area: 'src',
    ...(after === undefined
      ? {}
      : { complexity: { before: 0, after, delta: after, functions: [] } }),
  })
  /**
   * Create a dated revision.
   * @param id - Revision identifier.
   * @param date - Author date.
   * @param files - Changed paths.
   * @returns Commit fixture.
   */
  const commit = (id: string, date: string, files: ChangedFile[]): Commit => ({
    id,
    date,
    files,
    name: 'A',
    email: 'a',
    parents: [],
    subject: 's',
    type: 'feat',
    title: 't',
    scope: '',
    summary: '',
    added: 0,
    deleted: 0,
    author: 'a',
    feature: '',
    reviewed: 'rules',
    findings: [],
    links: [],
  })
  const history = codebaseHistory(
    [
      commit('c1', '2025-01-05', [file('src/a.ts', 10, 4), file('b.md', 3)]),
      commit('c2', '2025-02-05', [file('src/a.ts', 5, 9)]),
      commit('c3', '2025-03-05', [file('src/lib/c.ts', 7, 2)]),
    ],
    7,
  )
  /**
   * Mount a map with spies and the three-period history.
   * @returns Host, spies and the mounted map.
   */
  const mount = () => {
    const root = document.createElement('div')
    const open = vi.fn()
    const onPeriod = vi.fn()
    const map = codebaseMap(root, open, onPeriod)
    map.update(history)
    return { root, open, onPeriod, map }
  }
  /**
   * Read the period label on screen.
   * @param root - Map host.
   * @returns Period text.
   */
  const when = (root: HTMLElement) => found(root, '.cb-when b').textContent
  /**
   * Click the first element matching a selector.
   * @param root - Map host.
   * @param selector - CSS selector.
   */
  const press = (root: HTMLElement, selector: string) => {
    root.querySelector<HTMLElement>(selector)?.click()
  }
  /**
   * List the tile ids last sent to the chart.
   * @returns Paths in drawing order.
   */
  const tiles = () =>
    chart.setOption.mock.calls.at(-1)?.[0].series[0]?.data.map((d) => d.id)
  /**
   * Build a model for one selection in the fixture history.
   * @param selected - Highlighted path.
   * @returns View model at the newest period.
   */
  const modelFor = (selected: string) =>
    mapModel({
      history,
      index: 2,
      folder: '',
      selected,
      mode: 'list',
      color: 'change',
      concern: 'complexity',
      playing: true,
      pages: 1,
    })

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
  })
  afterEach(vi.restoreAllMocks)

  describe('folderSummary', () => {
    it('should total children and count shared revisions once', () => {
      const child = {
        name: 'a.ts',
        path: 'src/lib/a.ts',
        folder: false,
        files: 1,
        lines: 10,
        complexity: 4,
        added: 10,
        deleted: 1,
        growth: 4,
        total: 6,
        recent: 1,
        commits: ['c1'],
      }

      expect(folderSummary('src/lib/', [child, child])).toEqual({
        name: 'lib/',
        path: 'src/lib/',
        folder: true,
        files: 2,
        lines: 20,
        complexity: 8,
        added: 20,
        deleted: 2,
        growth: 8,
        total: 12,
        recent: 2,
        commits: ['c1'],
      })
    })
  })

  describe('mapModel', () => {
    it('should focus the open folder with no history trail at the root', () => {
      const model = modelFor('')

      expect(model.focus).toMatchObject({ path: '', lines: 25, complexity: 11 })
      expect(model.trail).toEqual([])
      expect(model.everChanged).toEqual([])
      expect(model).toMatchObject({
        mode: 'list',
        color: 'change',
        playing: true,
      })
    })

    it('should focus a selected tile and trace its history', () => {
      const model = modelFor('src/')

      expect(model.focus.path).toBe('src/')
      expect(model.trail).toEqual([4, 9, 11])
      expect(model.everChanged).toEqual(['c1', 'c2', 'c3'])
    })

    it('should rank, total and trace by the followed concern', () => {
      const model = mapModel({
        history,
        index: 2,
        folder: '',
        selected: 'src/',
        mode: 'list',
        color: 'level',
        concern: 'churn',
        playing: false,
        pages: 1,
      })

      expect(model.concern).toBe('churn')
      expect(model.ranked.map((n) => [n.path, n.total])).toEqual([
        ['src/a.ts', 15],
        ['src/lib/c.ts', 7],
        ['b.md', 3],
      ])
      expect(model.focus).toMatchObject({ path: 'src/', total: 22, recent: 7 })
      expect(model.trail).toEqual([10, 15, 22])
    })

    it('should focus a ranked file that is not an immediate child', () => {
      expect(modelFor('src/lib/c.ts').focus).toMatchObject({
        path: 'src/lib/c.ts',
        folder: false,
      })
    })

    it('should bound tiles and ranked files', () => {
      const files = Array.from({ length: tileLimit + 4 }, (_, i) =>
        file(String(i) + '.ts', i + 1, i),
      )
      const model = mapModel({
        history: codebaseHistory([commit('c1', '2025-01-05', files)], 7),
        index: 0,
        folder: '',
        selected: '',
        mode: 'map',
        color: 'level',
        concern: 'complexity',
        playing: false,
        pages: 1,
      })

      expect(model.nodes).toHaveLength(tileLimit)
      expect(model.hiddenNodes).toBe(4)
      expect(model.ranked).toHaveLength(rankLimit)
      expect(model.hiddenRanked).toBe(tileLimit + 4 - rankLimit)
    })
  })

  describe('codebaseMap', () => {
    it('should open on the newest period and report it', () => {
      const { root, onPeriod } = mount()

      expect(when(root)).toBe('2025-03')
      expect(onPeriod).toHaveBeenCalledExactlyOnceWith(2)
      expect(tiles()).toEqual(['src/', 'b.md'])
      expect(chart.resize).toHaveBeenCalledTimes(1)
      resizers[0]?.()
      expect(chart.resize).toHaveBeenCalledTimes(2)
    })

    it('should drill into a folder tile and toggle a file selection', () => {
      const { root } = mount()
      const [[, click] = []] = chart.on.mock.calls
      assertFixture(click)

      click({ name: 'unknown' })
      click({ name: 'src/' })
      expect(tiles()).toEqual(['src/a.ts', 'src/lib/'])
      click({ name: 'src/a.ts' })
      expect(found(root, '.cb-detail b').textContent).toBe('src/a.ts')
      click({ name: 'src/a.ts' })
      expect(found(root, '.cb-detail b').textContent).toBe('src/')
      press(root, '.cb-crumbs button')
      expect(tiles()).toEqual(['src/', 'b.md'])
    })

    it('should replay from the oldest period and stop at the newest', () => {
      vi.useFakeTimers()
      const { root, onPeriod } = mount()

      press(root, '.cb-play')
      expect(when(root)).toBe('2025-01')
      expect(found(root, '.cb-play').textContent).toContain('Pause')
      vi.advanceTimersByTime(1100)
      expect(when(root)).toBe('2025-02')
      vi.advanceTimersByTime(1100)
      expect(when(root)).toBe('2025-03')
      expect(found(root, '.cb-play').textContent).toContain('Play')
      vi.advanceTimersByTime(5000)
      expect(onPeriod.mock.calls).toEqual([[2], [0], [1], [2]])
    })

    it('should pause on request and when the user steps manually', () => {
      vi.useFakeTimers()
      const { root, map } = mount()

      map.show(0)
      press(root, '.cb-play')
      expect(when(root)).toBe('2025-02')
      press(root, '.cb-play')
      expect(found(root, '.cb-play').textContent).toContain('Play')
      vi.advanceTimersByTime(3000)
      expect(when(root)).toBe('2025-02')
      map.show(0)
      press(root, '.cb-play')
      press(root, '[aria-label="Previous period"]')
      vi.advanceTimersByTime(3000)
      expect(when(root)).toBe('2025-01')
    })

    it('should clamp an out-of-range period', () => {
      const { root, map } = mount()

      map.show(99)
      expect(when(root)).toBe('2025-03')
      map.show(-4)
      expect(when(root)).toBe('2025-01')
    })

    it('should switch color and view without redrawing a hidden map', () => {
      const { root, open } = mount()
      const select = root.querySelector<HTMLSelectElement>('.cb-color')

      Object.assign(select ?? {}, { value: 'change' })
      select?.dispatchEvent(new Event('change'))
      const drawn = chart.setOption.mock.calls.length
      press(root, '[data-mode=list]')
      press(root, '.cb-rank li button')
      press(root, '.cb-all')

      expect(chart.setOption).toHaveBeenCalledTimes(drawn)
      expect(found(root, '.cb-detail b').textContent).toBe('src/a.ts')
      expect(open).toHaveBeenCalledExactlyOnceWith('src/a.ts', ['c1', 'c2'])
    })

    it('should stop replaying once the map is no longer on screen', () => {
      vi.useFakeTimers()
      const { root, onPeriod } = mount()
      const view = document.createElement('div')
      view.append(root)

      press(root, '.cb-play')
      view.hidden = true
      vi.advanceTimersByTime(5000)

      expect(when(root)).toBe('2025-01')
      expect(found(root, '.cb-play').textContent).toContain('Play')
      expect(onPeriod.mock.calls).toEqual([[2], [0]])
    })

    it('should keep a ranked file selected when showing its folder on the map', () => {
      const { root } = mount()

      press(root, '[data-mode=list]')
      press(root, '.cb-rank li button')
      press(root, '.cb-locate')

      expect(tiles()).toEqual(['src/a.ts', 'src/lib/'])
      expect(found(root, '.cb-detail b').textContent).toBe('src/a.ts')
      expect(found(root, '[data-mode=map]').ariaPressed).toBe('true')
    })

    it('should show more entries on request and start over in another folder', () => {
      const files = Array.from({ length: tileLimit + 4 }, (_, i) =>
        file(String(i) + '.ts', i + 1, i),
      )
      const root = document.createElement('div')
      const map = codebaseMap(root, vi.fn(), vi.fn())
      map.update(codebaseHistory([commit('c1', '2025-01-05', files)], 7))

      expect(tiles()).toHaveLength(tileLimit)
      press(root, '.cb-main > small .cb-more')
      expect(tiles()).toHaveLength(tileLimit + 4)
      map.update(codebaseHistory([commit('c1', '2025-01-05', files)], 7))
      expect(tiles()).toHaveLength(tileLimit)
    })

    it('should show an empty history without mounting a chart', () => {
      const root = document.createElement('div')
      const onPeriod = vi.fn()

      codebaseMap(root, vi.fn(), onPeriod).update(codebaseHistory([], 7))

      expect(when(root)).toBe('No dated commits')
      expect(onPeriod).toHaveBeenCalledExactlyOnceWith(0)
      expect(chart.setOption).toHaveBeenCalledTimes(0)
    })
  })
})
