// @vitest-environment jsdom
/** @file Verify timeline counts and date comparisons stay scoped to the slider. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { diffSummary, plotted } from './diff-summary.js'

describe('diff-summary.ts', () => {
  const base = analyze({
    id: 'a',
    parents: [],
    name: 'A',
    email: '',
    subject: 's',
    message: '',
    diff: '',
    date: '2026-01-01',
    files: [],
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('diffSummary', () => {
    it('should compare additions independently of deletions and counts unavailable dates only in totals', () => {
      const result = document.createElement('div')
      const first = { ...base, added: 8, deleted: 2 }
      const last = {
        ...first,
        committedAt: '2026-01-02T00:01Z',
        added: 10,
        deleted: 15,
      }
      diffSummary(result, [first, last])
      expect(result.querySelector('dl')?.textContent).toContain('Net lines+1')
      expect(result.textContent).toContain('2 more lines added')
      diffSummary(result, [
        { ...base, date: 'unknown', added: 30 },
        first,
        { ...last, added: 4 },
      ])
      expect(result.textContent).toContain('4 fewer lines added')
      diffSummary(result, [first, { ...last, added: 8 }])
      expect(result.textContent).toContain('Additions unchanged')
      diffSummary(result, [])
      expect(result.textContent).toContain('No diffs available')
      diffSummary(result, [base])
      expect(result.textContent).toContain('at least two')
      diffSummary(result, [
        first,
        { ...base, date: '2026-02-01', added: 1 },
        { ...base, date: '2026-03-30', added: 4 },
      ])
      expect(result.textContent).toContain('3 more lines added')
      expect(result.textContent).toContain('30-day')
    })
  })

  describe('plotted', () => {
    it('should resolve inclusive zoom limits and initial window', () => {
      const rows = Array.from({ length: 100 }, (_, i) => ({
        ...base,
        id: String(i),
      }))
      expect(plotted(rows, [{ startValue: 1, endValue: 2 }])).toEqual(
        rows.slice(1, 3),
      )
      expect(plotted(rows, undefined)).toEqual(rows.slice(45))
      expect(plotted(rows, { startValue: 1, endValue: '?' })).toHaveLength(55)
    })
  })
})
