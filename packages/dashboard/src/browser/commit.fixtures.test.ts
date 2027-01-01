/** @file Test the shared commit history fixtures. */

import { describe, expect, it } from 'vitest'
import {
  addedFile,
  datedCommit,
  numbered,
  rawCommit,
  sourceFile,
} from './commit.fixtures.js'

describe('commit.fixtures.ts', () => {
  describe('sourceFile', () => {
    it('should describe an unmoved text file under src', () => {
      const file = sourceFile({ path: 'src/a.ts' })

      expect([file.path, file.folder, file.area]).toEqual([
        'src/a.ts',
        'src',
        'src',
      ])
      expect([file.added, file.deleted, file.binary]).toEqual([0, 0, false])
      expect(file.ranges).toEqual([])
      expect(Object.keys(file)).toHaveLength(7)
    })

    it('should let stated fields replace defaults', () => {
      expect(
        sourceFile({ path: 'docs/b.md', added: 3, folder: 'docs' }),
      ).toMatchObject({
        path: 'docs/b.md',
        added: 3,
        folder: 'docs',
        area: 'src',
      })
    })
  })

  describe('numbered', () => {
    it('should copy the revision under consecutive identifiers', () => {
      const base = datedCommit({ id: 'tip', date: '2025-01-05', added: 2 })

      const rows = numbered(base, 3)

      expect(rows.map((row) => row.id)).toEqual(['0', '1', '2'])
      expect(rows.map((row) => row.added)).toEqual([2, 2, 2])
      expect(Object.isFrozen(rows)).toBe(true)
      expect(base.id).toBe('tip')
    })

    it('should return no rows for a count of zero', () => {
      expect(numbered({ id: 'a' }, 0)).toEqual([])
    })
  })

  describe('datedCommit', () => {
    it('should create an empty rule-reviewed feature revision', () => {
      const commit = datedCommit({ id: 'c1', date: '2025-01-05' })

      expect([commit.id, commit.date]).toEqual(['c1', '2025-01-05'])
      expect([commit.type, commit.reviewed]).toEqual(['feat', 'rules'])
      expect([commit.name, commit.author, commit.email]).toEqual([
        'A',
        'a',
        'a',
      ])
      expect([commit.subject, commit.title]).toEqual(['s', 't'])
      expect([commit.summary, commit.scope, commit.feature]).toEqual([
        '',
        '',
        '',
      ])
      expect([commit.added, commit.deleted]).toEqual([0, 0])
      expect([commit.parents, commit.files]).toEqual([[], []])
      expect([commit.findings, commit.links]).toEqual([[], []])
      expect(Object.keys(commit)).toHaveLength(18)
    })

    it('should let stated fields replace defaults', () => {
      const files = [sourceFile({ path: 'src/a.ts' })]

      expect(
        datedCommit({ id: 'c2', date: '2025-02-05', files, added: 5 }),
      ).toMatchObject({
        id: 'c2',
        date: '2025-02-05',
        files,
        added: 5,
        name: 'A',
      })
    })
  })

  describe('addedFile', () => {
    it('should describe one added line in a text file', () => {
      expect(addedFile('src/a.ts')).toEqual({
        path: 'src/a.ts',
        binary: false,
        added: 1,
        deleted: 0,
      })
    })
  })

  describe('rawCommit', () => {
    it('should create a blank root revision without files', () => {
      expect(rawCommit()).toEqual({
        id: 'a',
        parents: [],
        name: '',
        email: '',
        date: '',
        subject: '',
        message: '',
        diff: '',
        files: [],
      })
    })

    it('should let stated fields replace defaults and add fields', () => {
      const files = [addedFile('a.ts')]

      expect(
        rawCommit({ id: 'tip', files, diffUnavailable: 'shallow' }),
      ).toMatchObject({
        id: 'tip',
        files,
        diffUnavailable: 'shallow',
        subject: '',
      })
    })
  })
})
