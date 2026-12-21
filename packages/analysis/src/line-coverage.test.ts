/** @file Verify coverage attribution on file paths and sparse new-side hunks. */

import {
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
  expectTypeOf,
} from 'vitest'
import { resolve } from 'node:path'
import {
  CoverageStatus,
  lineCoverage,
  lineEvidence,
  type LineEvidence,
} from './line-coverage.js'

describe('line-coverage.ts', () => {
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

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('lineEvidence', () => {
    it('should limit status to the four public coverage values and keeps JSON compatible', () => {
      expectTypeOf(lineEvidence).returns.toEqualTypeOf<LineEvidence>()
      expectTypeOf<string>().not.toExtend<LineEvidence['status']>()
      expect(CoverageStatus).toEqual({
        Unknown: 'unknown',
        Zero: 'zero',
        Partial: 'partial',
        Full: 'full',
      })
    })
    it('should distinguish unknown, measured zero and full execution', () => {
      expect(lineEvidence(undefined, [])).toEqual({
        status: CoverageStatus.Unknown,
      })
      expect(lineEvidence(new Map(), [])).toEqual({
        status: CoverageStatus.Unknown,
      })
      expect(lineEvidence(new Map([[7, 0]]), []).status).toBe(
        CoverageStatus.Zero,
      )
      expect(lineEvidence(new Map([[9, 1]]), []).status).toBe(
        CoverageStatus.Full,
      )
    })
  })

  describe('lineCoverage', () => {
    it('should join full paths, collapses repeated lines and only reports instrumented additions', () => {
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
        status: CoverageStatus.Partial,
        total: 4,
        covered: 1,
        added: 2,
        missedAdded: [6],
      })
    })
    it('should reject missing counters, collisions and negative counts', () => {
      expect(() =>
        lineCoverage({ 'a.ts': { ...counters, s: {} } }, root),
      ).toThrow('Missing statement')
      expect(() =>
        lineCoverage({ 'a.ts': counters, './a.ts': counters }, root),
      ).toThrow('Duplicate')
      expect(() =>
        lineCoverage({ 'a.ts': { ...counters, s: { a: -1 } } }, root),
      ).toThrow()
    })
  })
})
