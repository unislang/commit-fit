// @vitest-environment jsdom
/** @file Test date, revision and dimension filters. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { scope } from './scope.js'
import { analyze } from '@commit-fit/analysis'
import { ok as assertFixture } from 'node:assert/strict'

describe('scope.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('scope', () => {
    it('should filter historical scope by tag ancestry, contributor, period and project evidence', () => {
      const c = analyze({
        id: 'a',
        date: '2020-01-01',
        parents: [],
        name: 'Test',
        email: 'a',
        message: '',
        subject: 'a',
        diff: '',
        files: [{ path: 'x', added: 0, deleted: 0, binary: false }],
      })
      const first = c.files[0]
      assertFixture(first, 'Missing fixture')
      c.files = [
        {
          ...first,
          path: 'web/app.ts',
          language: 'TS',
          project: 'web',
          added: 1,
        },
        {
          ...first,
          path: 'api/app.py',
          language: 'Python',
          project: 'api',
          added: 200,
        },
      ]
      const root = document.createElement('div')
      const report = {
        head: 'b',
        generated: '2025-01-02',
        provider: '',
        repo: '',
        profiles: [],
        commits: [
          c,
          {
            ...c,
            id: 'b',
            parents: ['a'],
            author: 'b',
            committedAt: '2025-01-01',
            managers: ['pip'],
          },
        ],
      }
      scope(document.createElement('div'), report, vi.fn())
      const filters = scope(
        root,
        { ...report, revisions: [{ commit: 'a', name: 'v1' }] },
        vi.fn(),
      )
      filters.project.value = 'web'
      filters.language.value = 'Python'
      expect(filters.rows()).toEqual([])
      filters.language.value = 'TS'
      expect(filters.rows().map((row) => row.added)).toEqual([1, 1])
      filters.reset()
      for (const id of ['after', 'period', 'author', 'manager']) {
        const control = root.querySelector('#' + id)
        assertFixture(control instanceof HTMLSelectElement)
        control.selectedIndex = 1
        expect(filters.rows()).toHaveLength(1)
        filters.reset()
        expect(filters.rows()).toHaveLength(2)
      }
    })
  })
})
