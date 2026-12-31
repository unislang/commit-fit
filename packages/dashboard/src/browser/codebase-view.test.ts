// @vitest-environment jsdom
/** @file Test the codebase map's controls, ranked list and detail panel. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ok as assertFixture } from 'node:assert/strict'
import { render } from 'lit-html'
import type { CodebaseNode } from '@commit-fit/reporting'
import {
  controlValue,
  crumbs,
  mapTemplate,
  movement,
  type MapActions,
  type MapModel,
} from './codebase-view.js'
import { requiredWithin as found } from './element.js'

describe('codebase-view.ts', () => {
  /**
   * Build one measured node.
   * @param path - Repository-relative path.
   * @param extra - Field overrides.
   * @returns Node fixture.
   */
  const node = (
    path: string,
    extra: Partial<CodebaseNode> = {},
  ): CodebaseNode => ({
    name: path.slice(path.lastIndexOf('/', path.length - 2) + 1),
    path,
    folder: path.endsWith('/'),
    files: 1,
    lines: 100,
    complexity: 10,
    added: 0,
    deleted: 0,
    growth: 0,
    total: 10,
    recent: 0,
    commits: [],
    ...extra,
  })
  const file = node('src/a.ts', {
    added: 6,
    deleted: 1,
    growth: 3,
    recent: 3,
    commits: ['c2'],
  })
  /**
   * Build a view model for the src folder at the newest of two periods.
   * @param extra - Field overrides.
   * @returns Model fixture.
   */
  const model = (extra: Partial<MapModel> = {}): MapModel => ({
    periods: ['2025-01', '2025-02'],
    index: 1,
    playing: false,
    folder: 'src/',
    mode: 'map',
    color: 'level',
    concern: 'complexity',
    nodes: [node('src/lib/', { files: 4 }), file],
    hiddenNodes: 0,
    ranked: [file, node('src/lib/b.ts', { total: 0 })],
    hiddenRanked: 3,
    focus: file,
    trail: [7, 10],
    everChanged: ['c1', 'c2'],
    ...extra,
  })
  /**
   * Create spies for every map command.
   * @returns Action mocks.
   */
  const spies = () => ({
    play: vi.fn<() => void>(),
    seek: vi.fn<(index: number) => void>(),
    go: vi.fn<(folder: string) => void>(),
    locate: vi.fn<(folder: string, path: string) => void>(),
    more: vi.fn<() => void>(),
    select: vi.fn<(path: string) => void>(),
    setMode: vi.fn<(mode: 'map' | 'list') => void>(),
    setColor: vi.fn<(color: 'level' | 'change') => void>(),
    open: vi.fn<(label: string, ids: string[]) => void>(),
  })
  /**
   * Render a model into a detached host.
   * @param view - Model to show.
   * @param actions - Command spies.
   * @returns Host element.
   */
  const mount = (view: MapModel, actions: MapActions) => {
    const host = document.createElement('div')
    render(mapTemplate(view, actions), host)
    return host
  }
  /**
   * Click the first element matching a selector.
   * @param host - Rendered map.
   * @param selector - CSS selector.
   */
  const press = (host: HTMLElement, selector: string) => {
    host.querySelector<HTMLElement>(selector)?.click()
  }
  /**
   * Require the element at a position of a rendered list.
   * @param items - Rendered elements in document order.
   * @param index - Zero-based position.
   * @returns The element at that position.
   * @throws If the list is shorter.
   */
  const at = (items: readonly HTMLElement[], index: number) => {
    const item = items[index]
    assertFixture(item, 'Missing item ' + String(index))
    return item
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('controlValue', () => {
    it('should read the value of an input or select', () => {
      const input = document.createElement('input')
      input.value = '3'
      const event = new Event('input')
      input.dispatchEvent(event)

      expect(controlValue(event)).toBe('3')
    })

    it('should return an empty string for other targets', () => {
      const event = new Event('input')
      document.createElement('div').dispatchEvent(event)

      expect(controlValue(event)).toBe('')
    })
  })

  describe('crumbs', () => {
    it.each([
      ['', [{ label: 'Repository', path: '' }]],
      [
        'src/lib/',
        [
          { label: 'Repository', path: '' },
          { label: 'src', path: 'src/' },
          { label: 'lib', path: 'src/lib/' },
        ],
      ],
    ])('should list ancestors of "%s"', (folder, expected) => {
      expect(crumbs(folder)).toEqual(expected)
    })
  })

  describe('movement', () => {
    it.each([
      [{ recent: 3 }, '↑ +3'],
      [{ recent: -2 }, '↓ −2'],
      [{ commits: ['a'] }, '• changed'],
      [{}, ''],
    ])('should mark %j as "%s"', (extra, expected) => {
      expect(movement(node('a.ts', extra))).toBe(expected)
    })
  })

  describe('mapTemplate', () => {
    it('should move through time from the transport', () => {
      const actions = spies()
      const host = mount(model(), actions)
      const range = found(host, 'input[type=range]')

      press(host, '.cb-play')
      press(host, '[aria-label="Previous period"]')
      press(host, '[aria-label="Next period"]')
      range.dispatchEvent(new Event('input'))

      expect(found(host, '.cb-play').textContent).toContain('Play')
      expect(found(host, '.cb-when').textContent).toMatch(/2025-02\s+2 of\s+2/)
      expect(range.getAttribute('aria-valuetext')).toBe('2025-02')
      expect(actions.play).toHaveBeenCalledTimes(1)
      expect(actions.seek.mock.calls).toEqual([[0], [1]])
      expect(
        found(host, '[aria-label="Next period"]').hasAttribute('disabled'),
      ).toBe(true)
    })

    it('should navigate folders, colors and views from the toolbar', () => {
      const actions = spies()
      const host = mount(model({ color: 'change' }), actions)
      const select = host.querySelector<HTMLSelectElement>('.cb-color')
      assertFixture(select)
      const trail = [...host.querySelectorAll<HTMLElement>('.cb-crumbs button')]

      at(trail, 0).click()
      for (const value of ['level', 'change']) {
        select.value = value
        select.dispatchEvent(new Event('change'))
      }
      press(host, '[data-mode=list]')

      expect(trail.map((b) => b.textContent.trim())).toEqual([
        'Repository',
        'src',
      ])
      expect(at(trail, 1).getAttribute('aria-current')).toBe('location')
      expect(at(trail, 0).hasAttribute('aria-current')).toBe(false)
      expect(actions.go).toHaveBeenCalledExactlyOnceWith('')
      expect(actions.setColor.mock.calls).toEqual([['level'], ['change']])
      expect(actions.setMode).toHaveBeenCalledExactlyOnceWith('list')
      expect(found(host, '[data-mode=map]').getAttribute('aria-pressed')).toBe(
        'true',
      )
      expect(host.querySelectorAll('.cb-key span')).toHaveLength(6)
    })

    it('should offer every tile as a button and open the focused path', () => {
      const actions = spies()
      const host = mount(model({ hiddenNodes: 5 }), actions)
      const tiles = [...host.querySelectorAll<HTMLElement>('.cb-browse button')]

      at(tiles, 0).click()
      at(tiles, 1).click()
      press(host, '.cb-open')
      press(host, '.cb-all')

      expect(actions.go).toHaveBeenCalledExactlyOnceWith('src/lib/')
      expect(actions.select).toHaveBeenCalledExactlyOnceWith('src/a.ts')
      expect(actions.open.mock.calls).toEqual([
        ['src/a.ts · 2025-02', ['c2']],
        ['src/a.ts', ['c1', 'c2']],
      ])
      expect(found(host, '.cb-detail').textContent).toContain(
        '+6 −1 lines · complexity +3',
      )
      expect(found(host, '.cb-trail').textContent).toMatch(
        /Complexity 7 →\s+10\s+over 2 changed periods/,
      )
      expect(host.querySelector('.cb-locate')).toBeNull()
      expect(found(host, '.cb-plot').hidden).toBe(false)
      expect(found(host, '.cb-main > small').textContent).toMatch(
        /Showing the 2 largest of\s+7 entries/,
      )
    })

    it('should rank files and lead back to the map from a selected file', () => {
      const actions = spies()
      const host = mount(model({ mode: 'list', playing: true }), actions)
      const rows = [...host.querySelectorAll<HTMLElement>('.cb-rank li button')]

      at(rows, 1).click()
      press(host, '.cb-locate')

      expect(found(host, '.cb-play').textContent).toContain('Pause')
      expect(at(rows, 0).getAttribute('aria-pressed')).toBe('true')
      expect(at(rows, 0).textContent).toContain('a.ts')
      expect(found(at(rows, 0), '.cb-move').textContent).toBe('↑ +3')
      expect(found(at(rows, 0), 'i').style.width).toBe('100%')
      expect(found(host, '.cb-rank [role=status]').textContent).toBe(
        'Top 2 of 5 files by complexity',
      )
      expect(actions.select).toHaveBeenCalledExactlyOnceWith('src/lib/b.ts')
      press(host, '.cb-rank .cb-more')
      expect(actions.more).toHaveBeenCalledTimes(1)
      expect(actions.locate).toHaveBeenCalledTimes(1)
      expect(actions.go).toHaveBeenCalledTimes(0)
      expect(found(host, '.cb-plot').hidden).toBe(true)
      expect(found(host, '.cb-browse').hidden).toBe(true)
    })

    it('should word the ranking, legend and color choices for the followed concern', () => {
      const ranked = [
        node('src/a.ts', { total: 8, recent: 2 }),
        node('src/b.ts', { total: 2 }),
      ]
      const host = mount(
        model({ mode: 'list', concern: 'findings', ranked, hiddenRanked: 0 }),
        spies(),
      )
      const rows = [...host.querySelectorAll<HTMLElement>('.cb-rank li button')]
      const options = [...host.querySelectorAll('.cb-color option')]

      expect(found(host, '.cb-rank [role=status]').textContent).toBe(
        'Top 2 of 2 files by findings',
      )
      expect(rows.map((row) => found(row, 'b').textContent)).toEqual(['8', '2'])
      expect(found(at(rows, 1), 'i').style.width).toBe('25%')
      expect(found(at(rows, 0), '.cb-move').textContent).toBe('↑ +2')
      expect(found(host, '.cb-key').textContent).toContain('Color: findings')
      expect(options.map((option) => option.textContent.trim())).toEqual([
        'Findings so far',
        'Findings in this period',
      ])
    })

    it('should explain an empty history without offering actions', () => {
      const empty = model({
        periods: [],
        index: 0,
        folder: '',
        nodes: [],
        ranked: [],
        hiddenRanked: 0,
        focus: node('', { folder: true, files: 0, lines: 0, complexity: 0 }),
        trail: [],
        everChanged: [],
      })
      const host = mount(empty, spies())

      expect(found(host, '.cb-when').textContent).toMatch(
        /No dated commits\s+0 of\s+0/,
      )
      expect(found(host, '.cb-play').hasAttribute('disabled')).toBe(true)
      expect(found(host, '.empty-state').hidden).toBe(false)
      expect(found(host, '.cb-detail b').textContent).toBe('Repository')
      expect(found(host, '.cb-detail').textContent).toContain(
        'Unchanged in this period',
      )
      expect(host.querySelector('.cb-detail button')).toBeNull()
      expect(host.querySelector('.cb-trail')).toBeNull()
      expect(found(host, '.cb-rank [role=status]').textContent).toBe(
        'No files here at this period',
      )
    })

    it('should name the repository when opening root commits', () => {
      const actions = spies()
      const root = node('', { folder: true, commits: ['c2'] })
      const host = mount(model({ folder: '', focus: root }), actions)

      press(host, '.cb-open')
      press(host, '.cb-all')

      expect(actions.open.mock.calls).toEqual([
        ['Repository · 2025-02', ['c2']],
        ['Repository', ['c1', 'c2']],
      ])
    })
  })
})
