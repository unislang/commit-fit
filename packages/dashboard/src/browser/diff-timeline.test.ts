/** @file Test diff timeline ordering and labels. */

import { test, expect } from 'vitest'
import { analyze, measureComplexity } from '@commit-fit/analysis'
import { describe, diffTimeline, chronologicalOrder } from './diff-timeline.js'
test('timeline follows committer dates with signed churn and plain text summary tooltips', () => {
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
  expect(describe(undefined)).toBe('')
  expect(describe(c)).toContain('CC unmeasured')
  c = measureComplexity(
    c,
    () => new Map([['x.ts', { before: '', after: 'function a(){}' }]]),
  )
  expect(describe(c)).toContain('ΔCC 1')
  expect(describe({ ...c, baseline: { findings: [] } })).toContain(
    'Baseline CC 1',
  )
  const { delta, table } = diffTimeline(
    chronologicalOrder([c, { ...c, id: 'b', committedAt: '2024-12-01' }]),
  )
  expect(table[0]?.[0]).toBe('b')
  expect(delta.series).toMatchObject([{ data: [5, 5] }, { data: [-2, -2] }])
  const tip = delta.tooltip
  if (!tip || Array.isArray(tip) || typeof tip.formatter !== 'function')
    throw Error()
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
  expect(describe({ ...c, files: [] })).toContain('0 files')
  expect(format([value], '', () => undefined)).toContain(
    'Check  balances orders',
  )
  expect(format(value, '', () => undefined)).toContain('+5 / −2')
})
