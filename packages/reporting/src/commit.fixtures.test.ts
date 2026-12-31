/** @file Test the shared revision and changed-file fixtures. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changedFile, measured, revision } from './commit.fixtures.js'

describe('commit.fixtures.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('measured', () => {
    it.each([
      [0, 4, 4],
      [9, 2, -7],
      [3, 3, 0],
    ] as const)(
      'should report the net change from %i to %i',
      (before, after, delta) => {
        expect(measured(before, after)).toEqual({
          before,
          after,
          delta,
          functions: [],
        })
      },
    )
  })

  describe('changedFile', () => {
    it('should describe an unmoved text path under src', () => {
      expect(changedFile('src/a.ts')).toEqual({
        path: 'src/a.ts',
        added: 0,
        deleted: 0,
        binary: false,
        ranges: [],
        folder: 'src',
        area: 'src',
      })
    })

    it('should let overrides replace defaults and add fields', () => {
      expect(changedFile('lib/b.ts', { added: 6, role: 'test' })).toMatchObject(
        { path: 'lib/b.ts', added: 6, deleted: 0, role: 'test' },
      )
    })
  })

  describe('revision', () => {
    it('should create an empty feature revision', () => {
      const row = revision('c1', '2025-01-05')

      expect([row.id, row.date, row.type, row.reviewed]).toEqual([
        'c1',
        '2025-01-05',
        'feat',
        'rules',
      ])
      expect([row.name, row.author, row.email]).toEqual(['A', 'a', 'a'])
      expect([row.subject, row.title, row.scope]).toEqual(['s', 't', ''])
      expect([row.summary, row.feature]).toEqual(['', ''])
      expect([row.added, row.deleted]).toEqual([0, 0])
      expect([row.files, row.parents, row.findings, row.links]).toEqual([
        [],
        [],
        [],
        [],
      ])
      expect(Object.keys(row)).toHaveLength(18)
    })

    it('should let overrides replace defaults and add fields', () => {
      const files = [changedFile('src/a.ts')]

      expect(
        revision('c2', '2025-02-01', files, { type: 'fix', deleted: 3 }),
      ).toMatchObject({
        id: 'c2',
        date: '2025-02-01',
        type: 'fix',
        deleted: 3,
        files,
        name: 'A',
      })
    })
  })
})
