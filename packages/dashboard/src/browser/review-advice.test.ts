// @vitest-environment jsdom
/** @file Test the review action wording for reductions and for measured or unmeasured findings. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Reduction, ReviewItem } from '@commit-fit/reporting'
import { findingAdvice, reductionAdvice } from './review-advice.js'

describe('review-advice.ts', () => {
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

  /**
   * Collect the text of each direct child of a rendered action column.
   * @param parent - Action column.
   * @returns Text of every child in document order.
   */
  function parts(parent: HTMLElement) {
    return [...parent.children].map((child) => child.textContent)
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reductionAdvice', () => {
    it.each([
      [
        { ...reduction, after: 10 },
        'Review remaining branches',
        'Start with the paths that are hardest to test.',
        'File complexity also fell.',
      ],
      [
        { ...reduction, fileDelta: 3 },
        'Inspect file growth',
        'Check which helpers added new branches.',
        'File complexity rose. Check where decisions moved.',
      ],
      [
        { ...reduction, fileDelta: 0 },
        'Verify behavior with tests',
        'Check that the same cases still pass.',
        'Total file complexity stayed the same.',
      ],
    ] as const)(
      'should advise %o with "%s"',
      (entry, title, text, fileNote) => {
        const parent = document.createElement('div')
        reductionAdvice(parent, entry, 10)
        expect(parts(parent).slice(0, 2)).toEqual([title, text])
        expect(parent.querySelector('.review-file span')).toHaveProperty(
          'textContent',
          fileNote,
        )
      },
    )

    it('should reconcile the function change with the rest of the file', () => {
      const parent = document.createElement('div')
      reductionAdvice(parent, { ...reduction, fileDelta: 2 }, 10)
      expect(
        [...parent.querySelectorAll('.review-file dl div')].map(
          (term) => term.textContent,
        ),
      ).toEqual(['Function -12', 'Other code +14', 'Net file change +2'])
    })
  })

  describe('findingAdvice', () => {
    it('should show only the scanner detail for an unmeasured finding', () => {
      const parent = document.createElement('div')
      findingAdvice(parent, finding, false)
      expect(parts(parent)).toEqual(['What to check', finding.detail])
    })

    it.each([
      ['Complexity increase', 'Check branch coverage'],
      ['Long Method', 'Inspect the changed logic'],
    ] as const)(
      'should advise a measured %s finding to "%s"',
      (rule, title) => {
        const parent = document.createElement('div')
        findingAdvice(parent, { ...finding, rule }, true)
        expect(parts(parent)).toEqual([
          title,
          finding.reason,
          'Review guidance' + finding.detail,
        ])
      },
    )

    it('should warn that an anonymous callback may have moved', () => {
      const parent = document.createElement('div')
      const location = {
        basis: 'measurement' as const,
        path: 'src/app.ts',
        symbol: 'run.(anonymous)',
      }
      findingAdvice(parent, { ...finding, location }, true)
      expect(parts(parent)).toEqual([
        'Verify the callback in the latest code',
        'Anonymous callbacks can move. This score applies to the linked change.',
        'Review guidance' + finding.detail,
      ])
    })
  })
})
