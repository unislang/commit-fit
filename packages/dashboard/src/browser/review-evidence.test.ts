// @vitest-environment jsdom
/** @file Test revision-level review decisions, chart semantics and keyboard-friendly links. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import type { ReviewItem, Reduction } from '@commit-fit/reporting'
import { reviewEvidence } from './review-evidence.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('review-evidence.ts', () => {
  const reduction: Reduction = {
    id: '123456789abc',
    path: 'packages/sample.ts',
    symbol: 'analyze',
    before: 70,
    after: 14,
    delta: -56,
    fileDelta: 14,
  }

  const finding: ReviewItem = {
    id: 'abc',
    rule: 'Complexity increase',
    detail: 'Check the hardest path.',
    reason: 'Complexity grew.',
    priority: 'Elevated',
    severity: 'medium',
    occurrences: 1,
  }

  const measured = {
    basis: 'measurement' as const,
    path: 'src/app.ts',
    before: 5,
    after: 16,
  }

  /**
   * Create a single isolated review row using a nondefault threshold.
   * @param entry - Historical review evidence.
   * @returns Row container and action spy.
   */
  function render(entry: ReviewItem | Reduction) {
    const list = document.createElement('ol')
    const open = vi.fn()
    reviewEvidence(list, entry, undefined, 12, open)
    return { list, open }
  }

  /**
   * Locate an element that the scenario depends on.
   * @param root - Rendered review list.
   * @param selector - CSS selector for the expected element.
   * @returns The matching element.
   * @throws If the element was not rendered.
   */
  function required(root: HTMLElement, selector: string) {
    const node = root.querySelector<HTMLElement>(selector)
    assertFixture(node, 'missing ' + selector)
    return node
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reviewEvidence', () => {
    it('should keep reductions above the threshold visible and show increases elsewhere in the file', () => {
      const { list, open } = render(reduction)
      expect(list.textContent).toContain('Still needs review')
      expect(list.textContent).toContain('2 points above threshold')
      expect(list.textContent).toContain('Review ≥ 12')
      expect(list.textContent).toContain('Net file change +14')
      expect(
        [...list.querySelectorAll('.review-file dd')].map((d) => d.textContent),
      ).toEqual(['-56', '+70', '+14'])
      expect(
        required(list, '.review-chart').style.getPropertyValue('--limit'),
      ).toBe(String((12 / 70) * 100) + '%')
      expect(required(list, '.review-track .above').style.width).toBe('20%')
      required(list, 'button').click()
      expect(open).toHaveBeenCalledExactlyOnceWith(reduction.id)
    })
    it.each([
      ['High', 'high'],
      ['Elevated', 'medium'],
      ['Review', 'medium'],
      ['Context', 'medium'],
    ] as const)(
      'should use the %s priority for the left bar and keep the badge neutral',
      (priority, severity) => {
        const { list } = render({
          ...finding,
          priority,
          severity,
        })
        expect(required(list, 'li').className).toBe('tone-' + priority)
        expect(required(list, '.review-badge').className).toBe('review-badge')
        expect(required(list, '.review-badge').textContent).toBe(priority)
      },
    )
    it('should separate function threshold status from whole-file concerns', () => {
      const below = { ...reduction, after: 11, delta: -59 }
      const mixed = render(below).list
      expect(required(mixed, 'li').className).toBe('tone-Caution')
      expect(required(mixed, '.review-badge').textContent).toBe(
        'Below threshold',
      )
      expect(mixed.textContent).toContain('Inspect file growth')
      for (const fileDelta of [0, -1]) {
        const lower = render({ ...below, fileDelta }).list
        expect(required(lower, 'li').className).toBe('tone-Improved')
        expect(required(lower, '.review-badge').textContent).toBe(
          'Below threshold',
        )
        expect(lower.textContent).toContain('Verify behavior with tests')
      }
    })
    it('should distinguish equality, local improvement and whole-file outcomes without color', () => {
      const equal = render({
        ...reduction,
        after: 12,
        delta: -58,
        fileDelta: 0,
      }).list
      expect(equal.textContent).toContain('At the review threshold')
      expect(required(equal, 'li').className).toBe('tone-Caution')
      expect(equal.textContent).toContain(
        'Total file complexity stayed the same',
      )
      expect(equal.textContent).toContain('Review remaining branches')
      const lower = render({
        ...reduction,
        after: 11,
        delta: -59,
        fileDelta: -12,
      }).list
      expect(lower.textContent).toContain('1 point below threshold')
      expect(lower.textContent).toContain('File complexity also fell')
      expect(lower.querySelector('.review-track .below')).toBeTruthy()
    })
    it('should label a later comparison, expose guidance and link directly to the measured commit', () => {
      const { list, open } = render({
        ...finding,
        location: { ...measured, line: 23, symbol: 'run' },
        later: { id: 'later', after: 9 },
      })
      expect(list.textContent).toContain('src/app.ts · Line 23')
      expect(list.textContent).toContain('Later · 3 points below threshold')
      expect(
        [...list.querySelectorAll('.review-bar b')].map((el) => el.textContent),
      ).toEqual(['5', '16', '9'])
      expect(required(list, 'details').textContent).toContain(finding.detail)
      required(list, 'button:last-child').click()
      expect(open).toHaveBeenCalledExactlyOnceWith('later')
    })
    it('should avoid applying function thresholds to other units or incomplete measurements', () => {
      expect(
        render({ ...reduction, before: 13, after: 12, delta: -1 }).list
          .textContent,
      ).toContain('1 point lower')
      const lines = render({
        ...finding,
        rule: 'Long Method',
        location: measured,
      }).list
      expect(lines.textContent).toContain('Method length in lines')
      expect(lines.textContent).toContain('Change +11')
      expect(lines.querySelector('.review-marker')).toBeNull()
      for (const entry of [
        finding,
        { ...finding, rule: 'custom', location: measured },
        {
          ...finding,
          location: { basis: 'pattern' as const, path: '<img>', before: 1 },
        },
      ]) {
        const { list } = render(entry)
        expect(list.querySelector('figure')).toBeNull()
        expect(list.textContent).toContain(entry.detail)
        expect(list.textContent).toContain(entry.reason)
        expect(list.querySelector('img')).toBeNull()
      }
      expect(
        render({
          ...finding,
          location: { ...measured, symbol: 'run.(anonymous)' },
        }).list.textContent,
      ).toContain('Anonymous callbacks')
    })
  })
})
