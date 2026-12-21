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
      for (const k of [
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
      ])
        assert.equal(keys(c, k).length, 1)
      const boundary = { ...c, diffUnavailable: 'shallow' as const }
      for (const dim of ['Files', 'Lines'])
        assert.deepEqual(keys(boundary, dim), [])
      assert.deepEqual(keys(boundary, 'Author'), [c.author])
      assert.throws(() => keys(c, 'invalid'))
      for (const dim of ['Manager', 'Tool', 'Library', 'Language'])
        assert.deepEqual(keys(c, dim), [])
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
      for (const dim of ['Manager', 'Tool', 'Library', 'Language', 'Project'])
        assert.equal(keys(enriched, dim).length, 1)
      for (const q of ['pnpm', 'typescript', 'nx', 'vue', 'task: 1'])
        assert.ok(matchesSearch(enriched, q))
      for (const q of [
        '',
        'page.ts',
        'Product',
        'Test gap',
        'medium',
        'coverage',
      ])
        assert.ok(matchesSearch(c, q))
    })
  })
})
