// @vitest-environment jsdom
/** @file Check time explorer wording, legend keys, period lookup and table row marking. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Period } from '@commit-fit/reporting'
import {
  highlightRow,
  legend,
  peakReversal,
  savedIndex,
  viewHeading,
  viewNote,
  windowCaption,
} from './trend-view.js'

describe('trend-view.ts', () => {
  /**
   * Build a table region whose rows hold the given cell markup.
   * @param cells - Trusted fixture markup for one cell per row.
   * @returns Detached region containing the table.
   */
  function region(cells: readonly string[]) {
    const area = document.createElement('div')
    const body = area.appendChild(document.createElement('table')).createTBody()
    for (const cell of cells) body.insertRow().insertCell().innerHTML = cell
    return area
  }

  /**
   * Read the pressed state of every button in a region.
   * @param area - Region searched.
   * @returns Pressed attribute values in document order.
   */
  function pressed(area: HTMLElement) {
    return [...area.querySelectorAll('button')].map((button) =>
      button.getAttribute('aria-pressed'),
    )
  }

  const point: Period = {
    date: '2025-01',
    rows: [],
    selected: [],
    eligible: 0,
    open: 0,
    low: 0,
    high: 0,
    close: null,
    average: null,
    increases: 0,
    decreases: 0,
    reversal: 0,
  }
  const series: Period[] = [
    point,
    { ...point, date: '2025-02', reversal: 4 },
    { ...point, date: '2025-03', reversal: 4 },
  ]

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('viewNote', () => {
    it.each([
      [true, 'Cyclomatic complexity', 'Select a folder'],
      [false, 'Cyclomatic complexity', 'Cumulative measured changes'],
      [false, 'DIFF defect signals', 'Suspected behavior errors'],
      [false, 'Review findings', 'Share of commits with at least one'],
      [false, 'Corrective changes', 'Share of commits classified as fix'],
    ] as const)(
      'should explain the view when files is %s for %s',
      (files, metric, expected) => {
        expect(viewNote(files, metric)).toContain(expected)
      },
    )
  })

  describe('viewHeading', () => {
    it.each([
      [3, '', 'Review findings · All dates'],
      [3, '2025-02', 'Review findings · 2025-02'],
      [
        0,
        '2025-02',
        'No dated non-merge commits in this selection. Broaden the period or clear history filters.',
      ],
    ] as const)(
      'should title %i periods scoped to "%s"',
      (periods, scope, expected) => {
        expect(viewHeading(periods, 'Review findings', scope)).toBe(expected)
      },
    )
  })

  describe('windowCaption', () => {
    it('should describe the visible range with one-based grouped numbers', () => {
      expect(windowCaption(1080, 1200, 1251)).toBe(
        'Periods 1,081–1,200 of 1,251 · Move through history to change the visible range.',
      )
    })
  })

  describe('legend', () => {
    it.each([
      [true, ['Increase', 'Decrease', 'Close', '7-period mean']],
      [false, ['Rate', '7-period mean']],
    ] as const)(
      'should replace the keys when complexity is %s',
      (cc, expected) => {
        const host = document.createElement('div')
        host.append('stale')
        legend(host, cc, '7')

        expect([...host.children].map((key) => key.textContent)).toEqual(
          expected,
        )
        expect(host.lastElementChild).toHaveProperty('className', 'key-mean')
        expect(host.textContent).not.toContain('stale')
      },
    )
  })

  describe('peakReversal', () => {
    it('should return the first period with the largest reversal', () => {
      expect(peakReversal(series)).toBe(series[1])
    })

    it.each([[[]], [[point]]])(
      'should return undefined when nothing reversed in %j',
      (flat) => {
        expect(peakReversal(flat)).toBeUndefined()
      },
    )
  })

  describe('savedIndex', () => {
    it.each([
      ['2025-02-14', 1],
      ['2025', 2],
      ['2024', 2],
      ['', 2],
      [undefined, 2],
    ] as const)('should locate the period related to %s', (date, expected) => {
      expect(savedIndex(series, date)).toBe(expected)
    })

    it('should return minus one for an empty series', () => {
      expect(savedIndex([], '2025')).toBe(-1)
    })
  })

  describe('highlightRow', () => {
    it('should move the pressed state and center the selected row', () => {
      const area = region([
        '<button aria-pressed="true">a</button>',
        '<button aria-pressed="false">b</button>',
      ])
      const row = area.querySelectorAll('tr').item(1)
      vi.spyOn(row, 'offsetTop', 'get').mockReturnValue(100)
      vi.spyOn(area, 'clientHeight', 'get').mockReturnValue(40)
      highlightRow(area, 1)

      expect(pressed(area)).toEqual(['false', 'true'])
      expect(area.scrollTop).toBe(80)
    })

    it('should only release the pressed row when the index is absent', () => {
      const area = region(['<button aria-pressed="true">a</button>'])
      highlightRow(area, 3)

      expect(pressed(area)).toEqual(['false'])
    })

    it('should tolerate a row without a button and a region without a table', () => {
      const area = region(['plain'])
      const empty = document.createElement('div')
      highlightRow(area, 0)
      highlightRow(empty, 0)

      expect(pressed(area)).toEqual([])
      expect(empty.childElementCount).toBe(0)
    })
  })
})
