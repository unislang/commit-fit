// @vitest-environment jsdom
/** @file Test vital sign tiles, their comparisons and drill-down. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Vital, Vitals } from '@commit-fit/reporting'
import { comparison, drawVitals, vitalValue } from './vitals-panel.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('vitals-panel.ts', () => {
  /**
   * Read the text of an element inside a root.
   * @param root - Element searched.
   * @param selector - CSS selector of the element.
   * @returns Its text, or undefined when it is absent.
   */
  function text(root: Element, selector: string) {
    return root.querySelector(selector)?.textContent
  }

  /**
   * Build one compared signal.
   * @param extra - Field overrides.
   * @returns Signal fixture.
   */
  const vital = (extra: Partial<Vital> = {}): Vital => ({
    key: 'complexity',
    current: 12,
    previous: 4,
    series: [1, 5, 12],
    commits: ['a', 'b'],
    ...extra,
  })
  /**
   * Wrap signals in a compared window.
   * @param items - Signals to show.
   * @param extra - Window overrides.
   * @returns Vitals fixture.
   */
  const data = (items: Vital[], extra: Partial<Vitals> = {}): Vitals => ({
    days: 7,
    from: '2025-01-01',
    to: '2025-01-07',
    items,
    ...extra,
  })

  /**
   * Draw a window of signals into a detached host.
   * @param window - Signals and the compared dates.
   * @returns Host element and the drill-down spy.
   */
  const draw = (window: Vitals) => {
    const root = document.createElement('div')
    const open = vi.fn()
    drawVitals(root, window, open)
    return { root, open }
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('vitalValue', () => {
    it.each([
      ['complexity', 12.4, '+12'],
      ['complexity', -3, '-3'],
      ['complexity', 0, '0'],
      ['flagged', 33.333, '33.3%'],
      ['corrective', 50, '50%'],
      ['untested', 12.5, '12.5%'],
      ['size', 1234.5, '1,235 lines'],
    ] as const)('should format %s %d as %s', (key, value, expected) => {
      expect(vitalValue(key, value)).toBe(expected)
    })
  })

  describe('comparison', () => {
    it.each([
      [{ current: null }, 7, 'none', 'Not measured in the last 7 days'],
      [{ previous: null }, 1, 'none', 'No earlier 1 day to compare'],
      [{ current: 4.01 }, 7, 'steady', '= Same as the prior 7 days'],
      [{}, 7, 'up', '↑ 8 more than the prior 7 days'],
      [
        { key: 'flagged' as const, current: 10, previous: 22.5 },
        30,
        'down',
        '↓ 12.5 pts less than the prior 30 days',
      ],
    ])('should describe %j over %d days', (extra, days, tone, text) => {
      expect(comparison(vital(extra), days)).toEqual({ tone, text })
    })
  })

  describe('drawVitals', () => {
    it('should show the value, comparison, trend and evidence for each signal', () => {
      const { root, open } = draw(
        data([vital(), vital({ key: 'size', commits: ['a'], series: [] })]),
      )

      const tiles = [...root.querySelectorAll('.vital')]
      const [first, second] = tiles
      assertFixture(first)
      assertFixture(second)
      expect(text(root, '.vital-window')).toContain(
        'Last 7 days (2025-01-01 – 2025-01-07) compared with the 7 days before',
      )
      expect(tiles.map((tile) => tile.getAttribute('data-tone'))).toEqual([
        'up',
        'up',
      ])
      expect(text(first, 'strong')).toBe('+12')
      expect(first.querySelector('svg')).not.toBeNull()
      expect(second.querySelector('svg')).toBeNull()
      expect(text(second, 'button')).toContain('Open 1 commit')
      const evidence = first.querySelector('button')
      assertFixture(evidence)
      evidence.click()
      expect(open).toHaveBeenCalledExactlyOnceWith('Complexity added', [
        'a',
        'b',
      ])
    })

    it('should mark unmeasured signals and update in place', () => {
      const { root, open } = draw(data([vital()], { days: 1 }))

      drawVitals(
        root,
        data([vital({ current: null, commits: [] })], { days: 1 }),
        open,
      )

      expect(root.querySelectorAll('.vital')).toHaveLength(1)
      expect(text(root, 'strong')).toBe('—')
      expect(root.querySelector('strong[data-value]')).toBeNull()
      expect(root.querySelector('.vital button')).toBeNull()
      expect(text(root, '.vital-window')).toContain('Last 1 day ')
      expect(open).toHaveBeenCalledTimes(0)
    })

    it('should explain an undated selection', () => {
      const root = document.createElement('div')

      drawVitals(root, data([], { from: '', to: '' }), vi.fn())

      expect(text(root, '.vital-window')).toContain(
        'No dated commits in this selection',
      )
      expect(root.querySelectorAll('.vital')).toHaveLength(0)
    })
  })
})
