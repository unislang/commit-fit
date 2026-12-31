/** @file Test search, ranges and dimensional labels. */

import { describe, beforeEach, afterEach, it, vi } from 'vitest'
import assert from 'node:assert/strict'
import {
  bucket,
  fileBounds,
  lineBounds,
  matchesSearch,
} from '@commit-fit/domain'
import { analyze } from '@commit-fit/analysis'
import { keys } from './metrics.js'

describe('metrics.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('bucket', () => {
    it('should produce inclusive non-overlapping buckets', () => {
      assert.deepEqual(
        [0, 1, 2, 3, 4, 50, 51, 500, 501, 1000, 1001, 2504, 5001].map((n) =>
          bucket(n, fileBounds),
        ),
        [
          '0',
          '1',
          '2–3',
          '2–3',
          '4–5',
          '21–50',
          '51–100',
          '251–500',
          '501–1000',
          '501–1000',
          '1001–5000',
          '1001–5000',
          '5,001+',
        ],
      )
      assert.deepEqual(
        [0, 1, 10, 11, 50, 51, 1000, 1001, 5008, 100001].map((n) =>
          bucket(n, lineBounds),
        ),
        [
          '0',
          '1–10',
          '1–10',
          '11–50',
          '11–50',
          '51–100',
          '501–1000',
          '1001–2500',
          '5001–10000',
          '100,001+',
        ],
      )
    })
  })

  describe('matchesSearch', () => {
    it('should match values without exposing JSON keys', () => {
      const c = analyze({
        id: '001',
        subject: 'Add widget',
        message: '',
        date: '2025-01-01',
        name: 'Sam',
        email: 'Sam@example.org',
        files: [],
        parents: [],
        diff: '',
      })
      assert.ok(matchesSearch(c, 'WIDGET'))
      assert.equal(matchesSearch(c, 'findings'), false)
      assert.deepEqual(keys({ ...c, tags: undefined }, 'Tag'), [])
      assert.equal(matchesSearch({ ...c, tags: undefined }, 'missing'), false)
      assert.ok(matchesSearch({ ...c, tags: ['Node manifest'] }, 'manifest'))
    })
    it('should match observations and function names of measured files only', () => {
      const c = analyze({
        id: '002',
        subject: 'Add parser',
        message: '',
        date: '2025-01-02',
        name: 'Sam',
        email: 'sam@example.org',
        files: [{ path: 'src/a.ts', binary: false, added: 1, deleted: 0 }],
        parents: [],
        diff: '',
      })
      const score = { before: 1, after: 4, delta: 3 }
      const functions = [{ ...score, name: 'parseWidget' }]
      const observation = {
        ...score,
        name: 'render',
        line: 3,
        kind: 'Nested conditionals' as const,
        advice: 'Return early',
      }
      /**
       * Attach complexity measurements to every file of the commit.
       * @param observations - Structural observations, when recorded.
       * @returns Commit whose files carry the measurements.
       */
      const measured = (observations?: (typeof observation)[]) => ({
        ...c,
        files: c.files.map((f) => ({
          ...f,
          complexity: { ...score, functions, observations },
        })),
      })
      assert.deepEqual(
        ['PARSEWIDGET', 'render', 'nested cond', 'return early', 'absent'].map(
          (q) => matchesSearch(measured([observation]), q),
        ),
        [true, true, true, true, false],
      )
      assert.deepEqual(
        ['parsewidget', 'render'].map((q) => matchesSearch(measured(), q)),
        [true, false],
      )
      assert.equal(matchesSearch(c, 'parsewidget'), false)
    })
  })

  describe('keys', () => {
    it('should expose every dashboard dimension and search field', () => {
      const c = analyze({
        id: 'abc',
        name: 'Alex',
        email: 'e',
        date: '2026-01-02',
        subject: 'add widget',
        parents: [],
        message: '',
        diff: '',
        files: [{ path: 'ui/page.ts', binary: false, added: 1, deleted: 2 }],
      })
      const single = [
        'Files',
        'Lines',
        'File',
        'Folder',
        'Feature',
        'Type',
        'Author',
        'Month',
        'Area',
        'Tag',
        'Commit',
      ]
      assert.deepEqual(
        single.map((k) => keys(c, k).length),
        single.map(() => 1),
      )
      const boundary = { ...c, diffUnavailable: 'shallow' as const }
      assert.deepEqual(
        ['Files', 'Lines'].map((dim) => keys(boundary, dim)),
        [[], []],
      )
      assert.deepEqual(keys(boundary, 'Author'), [c.author])
      assert.throws(() => keys(c, 'invalid'))
      assert.throws(() => keys(c, 'toString'))
      assert.deepEqual(
        ['Manager', 'Tool', 'Library', 'Language'].map((dim) => keys(c, dim)),
        [[], [], [], []],
      )
      assert.deepEqual(keys(c, 'Project'), ['.'])
      const enriched = {
        ...c,
        files: c.files.map((f) => ({
          ...f,
          project: 'ui',
          language: 'TypeScript',
        })),
        managers: ['pnpm'],
        tools: ['Nx'],
        libraries: ['vue'],
        trailers: ['Task: 1'],
      }
      assert.deepEqual(
        ['Manager', 'Tool', 'Library', 'Language', 'Project'].map(
          (dim) => keys(enriched, dim).length,
        ),
        [1, 1, 1, 1, 1],
      )
      assert.deepEqual(
        ['pnpm', 'typescript', 'nx', 'vue', 'task: 1'].map((q) =>
          matchesSearch(enriched, q),
        ),
        [true, true, true, true, true],
      )
      assert.deepEqual(
        ['', 'page.ts', 'Product', 'Test gap', 'medium', 'coverage'].map((q) =>
          matchesSearch(c, q),
        ),
        [true, true, true, true, true, true],
      )
    })
  })
})
