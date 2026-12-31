// @vitest-environment jsdom
/** @file Test the map's detail panel: numbers, followed concern, history and commit links. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'lit-html'
import type { CodebaseNode } from '@commit-fit/reporting'
import { detail, type MapActions, type MapModel } from './codebase-detail.js'

describe('codebase-detail.ts', () => {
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
    name: path,
    path,
    folder: path.endsWith('/') || path === '',
    files: 2,
    lines: 1500,
    complexity: 12,
    added: 6,
    deleted: 1,
    growth: 3,
    total: 12,
    recent: 3,
    commits: ['c2'],
    ...extra,
  })
  /**
   * Build a view model focused on one file at the newest of two periods.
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
    nodes: [],
    hiddenNodes: 0,
    ranked: [],
    hiddenRanked: 0,
    focus: node('src/a.ts'),
    trail: [7, 12],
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
   * Render the panel into a detached host.
   * @param view - Model to show.
   * @param actions - Command spies.
   * @returns Host element.
   */
  const mount = (view: MapModel, actions: MapActions) => {
    const host = document.createElement('div')
    render(detail(view, actions), host)
    return host
  }
  /**
   * Read the panel's measures as label and value pairs.
   * @param host - Rendered panel.
   * @returns One pair per definition.
   */
  const measures = (host: HTMLElement) =>
    [...host.querySelectorAll('dl > div')].map((cell) => [
      cell.querySelector('dt')?.textContent,
      cell.querySelector('dd')?.textContent,
    ])

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('detail', () => {
    it("should state a file's measures, movement and complexity history", () => {
      const host = mount(model(), spies())

      expect(host.querySelector('small')?.textContent).toBe('File · 2025-02')
      expect(host.querySelector('b')?.textContent).toBe('src/a.ts')
      expect(measures(host)).toEqual([
        ['Lines', '1,500'],
        ['Complexity', '12'],
        ['Files', '2'],
      ])
      expect(host.querySelector('.cb-period')?.textContent.trim()).toBe(
        '+6 −1 lines · complexity +3',
      )
      expect(host.querySelector('.cb-trail')?.textContent).toMatch(
        /Complexity 7 →\s+12\s+over 2 changed periods/,
      )
    })

    it('should add the followed concern to the measures, movement and history', () => {
      const focus = node('src/', { total: 40, recent: 5 })
      const host = mount(
        model({ concern: 'findings', focus, trail: [35, 40] }),
        spies(),
      )

      expect(host.querySelector('small')?.textContent).toBe('Folder · 2025-02')
      expect(measures(host).at(-1)).toEqual(['Findings', '40'])
      expect(host.querySelector('.cb-period')?.textContent.trim()).toBe(
        '+6 −1 lines · complexity +3 · findings +5',
      )
      expect(host.querySelector('.cb-trail')?.textContent).toMatch(
        /Findings 35 →\s+40\s+over 2 changed periods/,
      )
    })

    it("should open the period's commits and the whole history of the path", () => {
      const actions = spies()
      const host = mount(model(), actions)

      host.querySelector<HTMLElement>('.cb-open')?.click()
      host.querySelector<HTMLElement>('.cb-all')?.click()

      expect(host.querySelector('.cb-open')?.textContent).toBe(
        'Open 1 from 2025-02',
      )
      expect(host.querySelector('.cb-all')?.textContent).toBe(
        'Open all 2 commits',
      )
      expect(actions.open.mock.calls).toEqual([
        ['src/a.ts · 2025-02', ['c2']],
        ['src/a.ts', ['c1', 'c2']],
      ])
      expect(host.querySelector('.cb-locate')).toBeNull()
    })

    it('should lead from a ranked file back to its folder on the map', () => {
      const actions = spies()
      const host = mount(model({ mode: 'list' }), actions)

      host.querySelector<HTMLElement>('.cb-locate')?.click()

      expect(actions.locate).toHaveBeenCalledExactlyOnceWith(
        'src/',
        model().focus.path,
      )
      expect(actions.go).toHaveBeenCalledTimes(0)
    })

    it('should describe an unchanged repository without actions or history', () => {
      const focus = node('', { commits: [], files: 0, lines: 0, complexity: 0 })
      const host = mount(
        model({ periods: [], index: 0, focus, trail: [], everChanged: [] }),
        spies(),
      )

      expect(host.querySelector('small')?.textContent).toBe('Folder · ')
      expect(host.querySelector('b')?.textContent).toBe('Repository')
      expect(host.querySelector('.cb-period')?.textContent.trim()).toBe(
        'Unchanged in this period',
      )
      expect(host.querySelector('button')).toBeNull()
      expect(host.querySelector('.cb-trail')).toBeNull()
    })

    it('should name the repository when opening root commits', () => {
      const actions = spies()
      const host = mount(model({ folder: '', focus: node('') }), actions)

      host.querySelector<HTMLElement>('.cb-open')?.click()

      expect(actions.open).toHaveBeenCalledExactlyOnceWith(
        'Repository · 2025-02',
        ['c2'],
      )
    })
  })
})
