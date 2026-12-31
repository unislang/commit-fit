// @vitest-environment jsdom
/** @file Test time period evidence and drill-down. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import { qualityMeasures, qualitySeries } from '@commit-fit/reporting'
import { inspectPeriod, number } from './time-inspector.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('time-inspector.ts', () => {
  /**
   * Activate every button the inspector currently shows.
   * @param root - Inspector region.
   */
  function press(root: HTMLElement) {
    for (const button of root.querySelectorAll('button')) button.click()
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('inspectPeriod', () => {
    it('should open scoped path, author and review evidence with missing and measured data', () => {
      const root = document.createElement('article')
      const select = vi.fn()
      const a = analyze({
        name: '',
        email: 'a',
        date: '2025-01-01',
        subject: 'fix: a',
        message: '',
        diff: '',
        id: 'a',
        files: [],
        parents: [],
      })
      for (const metric of qualityMeasures) {
        const p = qualitySeries([a], metric, 3)[0]
        assertFixture(p)
        inspectPeriod(root, p, metric, select)
      }
      const change = {
        ...a,
        complexity: { delta: 2, measured: 1, before: 2, after: 4 },
        name: 'A',
        files: [
          {
            path: 'foo',
            folder: '.',
            area: 'code',
            ranges: [],
            binary: false,
            added: 3,
            deleted: 1,
          },
          {
            path: 'bar',
            folder: '.',
            area: 'code',
            ranges: [],
            binary: false,
            added: 0,
            deleted: 1,
          },
        ],
        findings: [
          {
            rule: 'DIFF defect signal',
            detail: 'Check',
            severity: 'high' as const,
          },
        ],
        reviewed: 'full' as const,
      }
      for (const metric of qualityMeasures) {
        const p = qualitySeries(
          [change, { ...change, author: 'b', id: 'b' }],
          metric,
          2,
        )[0]
        assertFixture(p)
        inspectPeriod(root, p, metric, select)
        press(root)
      }
      expect(select).toHaveBeenCalledTimes(28)
      expect(select).toHaveBeenCalledWith('foo', ['a', 'b'])
      const mixed = qualitySeries([a, change], 'Corrective changes', 2)[0]
      assertFixture(mixed)
      inspectPeriod(root, mixed, 'Cyclomatic complexity', select)
      expect(number(null)).toBe('—')
    })
  })
})
