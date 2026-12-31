/** @file Test codebase tile colors, legends and labels. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CodebaseNode } from '@commit-fit/reporting'
import {
  band,
  codebaseSeries,
  colorModes,
  describe as describeNode,
  legend,
  shade,
  tile,
  tone,
} from './codebase-options.js'
import { colors, heat } from './palette.js'

describe('codebase-options.ts', () => {
  /**
   * Build one measured node.
   * @param extra - Field overrides.
   * @returns Node fixture.
   */
  const node = (extra: Partial<CodebaseNode> = {}): CodebaseNode => ({
    name: 'a.ts',
    path: 'src/a.ts',
    folder: false,
    files: 1,
    lines: 1200,
    complexity: 40,
    added: 0,
    deleted: 0,
    growth: 0,
    total: 40,
    recent: 0,
    commits: [],
    ...extra,
  })
  const level = { mode: 'level', concern: 'complexity' } as const
  const change = { mode: 'change', concern: 'complexity' } as const

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('band', () => {
    it.each([
      [0, 100, 0],
      [5, 0, 0],
      [1, 100, 1],
      [50, 100, 3],
      [100, 100, 5],
    ])('should place %d of %d in band %d', (value, max, expected) => {
      expect(band(value, max)).toBe(expected)
    })
  })

  describe('tone', () => {
    it.each([
      [{ recent: 2, commits: ['a'] }, '↑ Complexity grew', colors.warning],
      [{ recent: -2, commits: ['a'] }, '↓ Complexity fell', colors.positive],
      [{ commits: ['a'] }, '• Changed', colors.cobalt],
      [{}, 'Unchanged', colors.track],
    ])('should describe change for %j', (extra, label, color) => {
      expect(tone(node(extra), change, 40)).toMatchObject({ label, color })
    })

    it.each([
      [0, 'None', colors.track, colors.ink],
      [10, 'Low', heat[2], colors.ink],
      [40, 'Highest', heat[5], '#fff'],
    ])(
      'should shade a total of %d as %s with readable text',
      (total, label, color, ink) => {
        expect(tone(node({ total }), level, 40)).toEqual({ label, color, ink })
      },
    )

    it('should shade another concern by its amount inside the period', () => {
      const look = { mode: 'change', concern: 'findings' } as const

      expect(tone(node({ recent: 8 }), look, 8).label).toBe('Highest')
      expect(tone(node({ recent: 0 }), look, 8).label).toBe('None')
    })
  })

  describe('shade', () => {
    it('should read the total through the period or the amount inside it', () => {
      const measured = node({ total: 9, recent: 2 })

      expect(shade(measured, 'level')).toBe(9)
      expect(shade(measured, 'change')).toBe(2)
    })
  })

  describe('colorModes', () => {
    it('should name both measures in the words of the concern', () => {
      expect(colorModes('complexity')).toEqual([
        ['level', 'Complexity'],
        ['change', 'Change in this period'],
      ])
      expect(colorModes('churn')).toEqual([
        ['level', 'Lines changed so far'],
        ['change', 'Lines changed in this period'],
      ])
    })
  })

  describe('legend', () => {
    it('should list one entry per meaning for each color measure', () => {
      expect(legend(level)).toHaveLength(6)
      expect(legend({ mode: 'change', concern: 'findings' })).toHaveLength(6)
      expect(legend(level)[0]).toEqual({
        label: 'None',
        color: colors.track,
        ink: colors.ink,
      })
      expect(legend(change).map((entry) => entry.label)).toEqual([
        '↑ Complexity grew',
        '↓ Complexity fell',
        '• Changed',
        'Unchanged',
      ])
    })
  })

  describe('describe', () => {
    it.each([
      [{}, 'src/a.ts\n1,200 lines · complexity 40\nUnchanged in this period'],
      [
        { folder: true, files: 3, commits: ['a'], added: 5, deleted: 2 },
        'src/a.ts\n1,200 lines · complexity 40 · 3 files\nThis period: +5 −2 lines',
      ],
      [
        { commits: ['a'], added: 5, growth: 4 },
        'src/a.ts\n1,200 lines · complexity 40\nThis period: +5 −0 lines · complexity +4',
      ],
      [
        { commits: ['a'], deleted: 9, growth: -3 },
        'src/a.ts\n1,200 lines · complexity 40\nThis period: +0 −9 lines · complexity −3',
      ],
    ])('should summarize %j', (extra, expected) => {
      expect(describeNode(node(extra), 'complexity')).toBe(expected)
    })

    it('should add the followed concern on its own line', () => {
      expect(describeNode(node({ total: 7, recent: 2 }), 'findings')).toBe(
        'src/a.ts\n1,200 lines · complexity 40\nFindings: 7 so far · 2 in this period\nUnchanged in this period',
      )
    })
  })

  describe('codebaseSeries', () => {
    it('should key tiles by path, size them by lines and outline the selection', () => {
      const nodes = [node(), node({ path: 'src/b.ts', name: 'b.ts', lines: 0 })]

      const series = codebaseSeries(nodes, level, 'src/b.ts')

      expect(series.type).toBe('treemap')
      expect(series.data).toMatchObject([
        {
          id: 'src/a.ts',
          name: 'src/a.ts',
          value: 1200,
          itemStyle: { color: heat[5], borderWidth: 0 },
          label: { color: '#fff' },
        },
        { id: 'src/b.ts', value: 1, itemStyle: { borderWidth: 3 } },
      ])
    })

    it('should accept an empty folder', () => {
      expect(codebaseSeries([], level, '').data).toEqual([])
    })
  })

  describe('tile', () => {
    it('should label and describe a tile from its own node', () => {
      const fill = { color: '#123456', ink: '#fff', label: 'Low' }

      const item = tile(node(), fill, {
        selected: 'src/a.ts',
        summary: 'About a.ts',
      })

      expect(item.label.formatter()).toBe('a.ts\n1,200 lines')
      expect(item.tooltip.formatter()).toBe('About a.ts')
      expect(item).toMatchObject({
        id: 'src/a.ts',
        value: 1200,
        label: { color: '#fff', position: 'insideTopLeft' },
        itemStyle: { color: '#123456', borderWidth: 3 },
      })
    })
  })
})
