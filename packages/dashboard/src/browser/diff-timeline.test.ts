/** @file Test diff timeline ordering and labels. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze, measureComplexity } from '@commit-fit/analysis'
import {
  describe as describeChange,
  diffTimeline,
  chronologicalOrder,
} from './diff-timeline.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('diff-timeline.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('diffTimeline', () => {
    it('should order by committer date and show signed churn', () => {
      let c = analyze({
        name: 'Alex',
        email: 'a',
        subject: 'fix: validate',
        id: 'a',
        parents: [],
        date: '2025-01-01',
        message: '',
        diff: '',
        files: [{ path: 'x.ts', binary: false, added: 5, deleted: 2 }],
      })
      c.summary = 'Check {balances|orders}'
      expect(describeChange(undefined)).toBe('')
      expect(describeChange(c)).toContain('CC unmeasured')
      c = measureComplexity(
        c,
        () => new Map([['x.ts', { before: '', after: 'function a(){}' }]]),
      )
      expect(describeChange(c)).toContain('ΔCC 1')
      expect(describeChange({ ...c, baseline: { findings: [] } })).toContain(
        'Baseline CC 1',
      )
      const { delta, table } = diffTimeline(
        chronologicalOrder([c, { ...c, id: 'b', committedAt: '2024-12-01' }]),
      )
      expect(table.map((row) => row[0])).toEqual(['b', 'a'])
      expect(delta.series).toMatchObject([{ data: [5, 5] }, { data: [-2, -2] }])
      const tip = delta.tooltip
      assertFixture(
        !(!tip || Array.isArray(tip) || typeof tip.formatter !== 'function'),
      )
      const format = tip.formatter
      const value = {
        dataIndex: 0,
        seriesIndex: 0,
        name: '',
        data: 0,
        value: 0,
        $vars: [],
        componentType: 'series',
        componentIndex: 0,
        componentSubType: '',
      }
      expect(format([], '', () => undefined)).toBe('')
      expect(describeChange({ ...c, files: [] })).toContain('0 files')
      expect(format([value], '', () => undefined)).toContain(
        'Check  balances orders',
      )
      expect(format(value, '', () => undefined)).toContain('+5 / −2')
    })
  })
})
