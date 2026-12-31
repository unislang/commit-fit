// @vitest-environment jsdom
/** @file Test comparison derivation, threshold wording and bar emphasis for review evidence. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Reduction, ReviewItem } from '@commit-fit/reporting'
import { ok as assertFixture } from 'node:assert/strict'
import { bars, comparison, signed, type Comparison } from './review-chart.js'

describe('review-chart.ts', () => {
  const reduction: Reduction = {
    id: 'abc',
    path: 'src/app.ts',
    symbol: 'run',
    before: 20,
    after: 8,
    delta: -12,
    fileDelta: -12,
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
   * Draw one comparison into a detached container.
   * @param values - Measurements passed to the chart.
   * @returns The rendered figure.
   * @throws If no figure was rendered.
   */
  function draw(values: Comparison) {
    const parent = document.createElement('div')
    bars(parent, values)
    const figure = parent.querySelector('figure')
    assertFixture(figure, 'missing figure')
    return figure
  }

  /**
   * Collect the emphasis class of every bar in chronological order.
   * @param figure - Rendered comparison.
   * @returns Class names, empty for neutral bars.
   */
  function emphasis(figure: HTMLElement) {
    return [...figure.querySelectorAll('.review-track span')].map(
      (mark) => mark.className,
    )
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('comparison', () => {
    it('should compare a reduction against the complexity threshold', () => {
      expect(comparison(reduction, 10)).toEqual({
        label: 'Cyclomatic complexity',
        threshold: 10,
        before: 20,
        after: 8,
      })
    })

    it('should include a later reading only for a linked complexity finding', () => {
      const located = { ...finding, location: measured }
      expect(comparison(located, 10)).toEqual({
        label: 'Cyclomatic complexity',
        threshold: 10,
        before: 5,
        after: 16,
      })
      expect(
        comparison({ ...located, later: { id: 'later', after: 9 } }, 10),
      ).toEqual({
        label: 'Cyclomatic complexity',
        threshold: 10,
        before: 5,
        after: 16,
        later: 9,
      })
    })

    it('should use the pattern metric without a threshold for other rules', () => {
      expect(
        comparison({ ...finding, rule: 'Long Method', location: measured }, 10),
      ).toEqual({ label: 'Method length in lines', before: 5, after: 16 })
    })

    it.each([
      ['an unlocated finding', finding],
      ['an unknown rule', { ...finding, rule: 'custom', location: measured }],
      [
        'a missing after reading',
        { ...finding, location: { ...measured, after: undefined } },
      ],
      [
        'a missing before reading',
        { ...finding, location: { ...measured, before: undefined } },
      ],
    ] as const)('should return no comparison for %s', (_name, entry) => {
      expect(comparison(entry, 10)).toBeUndefined()
    })
  })

  describe('signed', () => {
    it.each([
      [3, '+3'],
      [0, '0'],
      [-2, '-2'],
    ] as const)('should format %i as %s', (value, expected) => {
      expect(signed(value)).toBe(expected)
    })
  })

  describe('bars', () => {
    it('should mark the threshold and emphasise later bars against it', () => {
      const figure = draw({
        label: 'Cyclomatic complexity',
        threshold: 10,
        before: 20,
        after: 12,
        later: 4,
      })
      expect(figure.style.getPropertyValue('--limit')).toBe('50%')
      expect(figure.textContent).toContain('Review ≥ 10')
      expect(figure.textContent).toContain('Later · 6 points below threshold')
      expect(emphasis(figure)).toEqual(['', 'above', 'below'])
    })

    it.each([
      [10, 'At the review threshold'],
      [11, '1 point above threshold'],
      [8, '2 points below threshold'],
    ] as const)(
      'should describe a score of %i against a threshold of ten',
      (after, expected) => {
        const figure = draw({ label: 'Score', threshold: 10, before: 5, after })
        expect(figure.textContent).toContain(expected)
      },
    )

    it('should leave a bar neutral when a score below the threshold did not improve', () => {
      const figure = draw({
        label: 'Score',
        threshold: 10,
        before: 4,
        after: 6,
      })
      expect(emphasis(figure)).toEqual(['', ''])
    })

    it('should show a plain change without a threshold', () => {
      const figure = draw({ label: 'Method length', before: 0, after: 0 })
      expect(figure.querySelector('.review-marker')).toBeNull()
      expect(figure.style.getPropertyValue('--limit')).toBe('')
      expect(figure.textContent).toContain('Change 0')
      expect(emphasis(figure)).toEqual(['', ''])
    })
  })
})
