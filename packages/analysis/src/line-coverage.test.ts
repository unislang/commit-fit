/** @file Verify coverage attribution on file paths and sparse new-side hunks. */
import { expect, test } from 'vitest'
import { resolve } from 'node:path'
import { lineCoverage, lineEvidence } from './line-coverage.js'

const root = resolve('work')
const counters = {
  statementMap: {
    a: { start: { line: 6 } },
    b: { start: { line: 2 } },
    c: { start: { line: 2 } },
    d: { start: { line: 8 } },
    e: { start: { line: 1 } },
  },
  s: { a: 0, b: 0, c: 1, d: 0, e: 0 },
}

test('joins full paths, collapses repeated lines and only reports instrumented additions', () => {
  const result = lineCoverage(
    {
      'pkg/a.ts': counters,
      [resolve(root, 'other/a.ts')]: counters,
      '../else.ts': counters,
    },
    root,
  )
  expect([...result.keys()]).toEqual(['pkg/a.ts', 'other/a.ts'])
  const evidence = lineEvidence(result.get('pkg/a.ts'), [
    { newStart: 2, added: 1, oldStart: 2, deleted: 1 },
    { newStart: 4, added: 0, oldStart: 4, deleted: 1 },
    { newStart: 6, added: 2, oldStart: 7, deleted: 0 },
  ])
  expect(evidence).toEqual({
    status: 'partial',
    total: 4,
    covered: 1,
    added: 2,
    missedAdded: [6],
  })
})
test('distinguishes unknown, measured zero and full execution', () => {
  expect(lineEvidence(undefined, [])).toEqual({ status: 'unknown' })
  expect(lineEvidence(new Map(), [])).toEqual({ status: 'unknown' })
  expect(lineEvidence(new Map([[7, 0]]), []).status).toBe('zero')
  expect(lineEvidence(new Map([[9, 1]]), []).status).toBe('full')
})
test('rejects missing counters, collisions and negative counts', () => {
  expect(() => lineCoverage({ 'a.ts': { ...counters, s: {} } }, root)).toThrow(
    'Missing statement',
  )
  expect(() =>
    lineCoverage({ 'a.ts': counters, './a.ts': counters }, root),
  ).toThrow('Duplicate')
  expect(() =>
    lineCoverage({ 'a.ts': { ...counters, s: { a: -1 } } }, root),
  ).toThrow()
})
