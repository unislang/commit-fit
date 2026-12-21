/** @file Verify cycle detection and structural measures on synthetic graphs. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { cyclicComponents, moduleStructure } from './module-structure.js'
describe('module-structure.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('cyclicComponents', () => {
    it('should separate self imports from overlapping cycles and ignore unresolved targets', () => {
      const links = new Map([
        ['x', new Set(['x'])],
        ['a', new Set(['b', 'unresolved'])],
        ['b', new Set(['a', 'c'])],
        ['c', new Set(['b'])],
      ])
      const groups = cyclicComponents(links).map((members) =>
        members.toSorted(),
      )
      expect(groups).toHaveLength(2)
      expect(groups).toContainEqual(['x'])
      expect(groups).toContainEqual(['a', 'b', 'c'])
    })
    it('should handle a long acyclic chain without recursive stack growth', () => {
      const links = new Map(
        Array.from({ length: 20000 }, (_, i) => [
          String(i),
          new Set([String(i + 1)]),
        ]),
      )
      expect(cyclicComponents(links)).toEqual([])
    })
  })
  describe('moduleStructure', () => {
    it('should exclude tests and unresolved edges from both counts and denominators', () => {
      const links = new Map([
        ['ui/a', new Set(['ui/b', 'core/c', 'test', 'missing'])],
        ['ui/b', new Set(['ui/a'])],
        ['core/c', new Set<string>()],
        ['test', new Set(['core/c'])],
      ])
      const result = moduleStructure(links, new Set(['test']))
      expect(result.edges).toBe(3)
      expect(result.crossFolderEdges).toBe(1)
      expect(result.folderLocality).toBeCloseTo(2 / 3)
      expect(result.files['ui/a']).toEqual({
        fanIn: 1,
        fanOut: 2,
        crossFolder: 1,
      })
      expect(result.files['core/c']).toEqual({
        fanIn: 1,
        fanOut: 0,
        crossFolder: 0,
      })
      expect(result.cycles).toHaveLength(1)
      expect(links.get('ui/a')?.size).toBe(4)
    })
    it('should mark an edgeless graph as unmeasured', () => {
      expect(moduleStructure(new Map(), new Set())).toEqual({
        files: {},
        edges: 0,
        crossFolderEdges: 0,
        cycles: [],
        folderLocality: null,
      })
    })
  })
})
