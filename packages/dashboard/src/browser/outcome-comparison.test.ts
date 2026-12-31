// @vitest-environment jsdom
/** @file Test ordering, local reference bands, missing values and paired savings. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import type { Outcome } from '@commit-fit/reporting'
import { comparisons } from './outcome-comparison.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('outcome-comparison.ts', () => {
  const base: Outcome = {
    name: 'Re-edits',
    unit: '%',
    current: 0,
    reference: 0,
    low: 0,
    high: 0,
    status: 'In range',
    action: 'Inspect changes',
    samples: 10,
    minimum: 3,
  }

  /**
   * Find a rendered element that the scenario requires.
   * @param host - Rendered comparison region.
   * @param selector - CSS selector for the element.
   * @returns The first matching element.
   * @throws When nothing matches.
   */
  function find(host: HTMLElement, selector: string) {
    const node = host.querySelector<HTMLElement>(selector)
    assertFixture(node, 'Missing ' + selector)
    return node
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('comparisons', () => {
    it('should move the first review item to the top without mutating report order', () => {
      const host = document.createElement('div')
      const concern: Outcome = {
        ...base,
        name: 'Repeat paths',
        current: 15,
        reference: 4,
        low: 0,
        high: 10,
        status: 'Below norm',
      }
      const rows = [base, concern]
      comparisons(host, rows, false)
      expect(find(host, 'h3').textContent).toBe(
        'Repeat paths · 15% vs a prior median of 4%',
      )
      expect(find(host, '.outcome-label').textContent).toBe('Repeat paths')
      expect(find(host, '.outcome-band').style.width).toContain('66.66')
      expect(find(host, 'details small').textContent).toContain('Middle half')
      expect(rows[0]).toBe(base)
      host.replaceChildren()
      comparisons(host, [base], false)
      expect(host.textContent).toContain('in range')
    })
    it('should keep incomplete evidence separate from typical readings', () => {
      const host = document.createElement('div')
      const unknown: Outcome = {
        ...base,
        status: 'Insufficient data',
        reference: null,
        high: null,
        low: null,
      }
      comparisons(host, [unknown, { ...unknown, current: null }], false)
      expect(host.textContent).toContain('More evidence needed')
      expect(host.textContent).toContain('2 measures need')
      expect(find(host, '.outcome-missing').hasAttribute('open')).toBe(false)
      host.replaceChildren()
      comparisons(host, [{ ...unknown, reference: 1 }], false)
      expect(host.textContent).toContain('1 measure needs')
    })
    it('should keep negative paired changes readable with zero at the right', () => {
      const host = document.createElement('div')
      const saving: Outcome = {
        ...base,
        paired: true,
        unit: 'CC',
        current: -0.001,
        status: 'Below norm',
        higherIsBetter: true,
      }
      comparisons(host, [saving], true)
      expect(find(host, 'h3').textContent).toContain('fell')
      expect(host.textContent).toContain('-0.0010 CC')
      expect(host.textContent).toContain('accepted pairs')
      expect(find(host, '.outcome-tick').style.left).toBe('100%')
      host.replaceChildren()
      comparisons(host, [{ ...base, low: null, high: null }], true, true)
      expect(host.textContent).toContain('Acceptance fell')
      host.replaceChildren()
      comparisons(
        host,
        [
          {
            ...base,
            current: 13,
            reference: 10,
            status: 'Below norm',
            unit: 'calls',
            name: 'Tool calls per pass',
          },
        ],
        true,
      )
      expect(find(host, 'h3').textContent).toBe(
        'Tool calls per pass rose from 10 to 13',
      )
    })
    it('should avoid a reassuring headline when neither variant succeeded', () => {
      const root = document.createElement('div')
      comparisons(root, [base], true, false, true)
      expect(find(root, 'h3').textContent).toContain('Neither variant passed')
    })
  })
})
