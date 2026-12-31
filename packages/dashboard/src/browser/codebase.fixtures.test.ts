/** @file Test the shared codebase map fixtures. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mapNode, mapSpies, mapView } from './codebase.fixtures.js'

describe('codebase.fixtures.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('mapNode', () => {
    it.each([
      ['src/a.ts', 'a.ts', false],
      ['src/lib/', 'lib/', true],
      ['top.ts', 'top.ts', false],
      ['', '', false],
    ] as const)('should name %j as %j', (path, name, folder) => {
      const node = mapNode(path)

      expect([node.name, node.path, node.folder]).toEqual([name, path, folder])
      expect([node.files, node.lines]).toEqual([1, 100])
      expect([node.complexity, node.total]).toEqual([10, 10])
      expect([node.added, node.deleted]).toEqual([0, 0])
      expect([node.growth, node.recent]).toEqual([0, 0])
      expect(node.commits).toEqual([])
    })

    it('should let overrides replace defaults', () => {
      expect(mapNode('src/a.ts', { name: 'a.ts', growth: 3 })).toMatchObject({
        name: 'a.ts',
        path: 'src/a.ts',
        growth: 3,
        total: 10,
      })
    })
  })

  describe('mapView', () => {
    it('should focus the given node in a paused src map that lists nothing', () => {
      const focus = mapNode('src/a.ts')
      const view = mapView(focus)

      expect(view.focus).toBe(focus)
      expect([view.periods, view.index]).toEqual([['2025-01', '2025-02'], 1])
      expect([view.playing, view.folder]).toEqual([false, 'src/'])
      expect([view.mode, view.color, view.concern]).toEqual([
        'map',
        'level',
        'complexity',
      ])
      expect([view.nodes, view.ranked, view.trail]).toEqual([[], [], []])
      expect([view.hiddenNodes, view.hiddenRanked]).toEqual([0, 0])
      expect(view.everChanged).toEqual(['c1', 'c2'])
    })

    it('should let overrides replace defaults', () => {
      const focus = mapNode('src/a.ts')

      expect(mapView(focus, { mode: 'list', trail: [7, 12] })).toMatchObject({
        mode: 'list',
        trail: [7, 12],
        focus,
        index: 1,
      })
    })
  })

  describe('mapSpies', () => {
    it('should create an uncalled spy for every map command', () => {
      const spies = mapSpies()

      expect(Object.keys(spies)).toEqual([
        'play',
        'seek',
        'go',
        'locate',
        'more',
        'select',
        'setMode',
        'setColor',
        'open',
      ])
      expect(Object.values(spies).map(vi.isMockFunction)).toEqual(
        Array.from({ length: 9 }, () => true),
      )
      expect(Object.values(spies).map((spy) => spy.mock.calls.length)).toEqual(
        Array.from({ length: 9 }, () => 0),
      )
    })

    it('should give every call its own spies', () => {
      const first = mapSpies()
      const second = mapSpies()

      first.go('src/')

      expect(first.go).toHaveBeenCalledExactlyOnceWith('src/')
      expect(second.go).toHaveBeenCalledTimes(0)
    })
  })
})
