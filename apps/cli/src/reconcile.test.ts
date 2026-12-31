/** @file Test Git log parsing, figure totals and difference reports for report reconciliation. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyze } from '@commit-fit/analysis'
import {
  differences,
  figuresOf,
  folderOf,
  logArgs,
  parseLog,
  reportFigures,
  type Figures,
} from './reconcile.js'

describe('reconcile.ts', () => {
  const record = '\x1e'
  const field = '\x1f'
  const none: Figures = {
    ...{ commits: 0, authors: 0, files: 0, added: 0, deleted: 0 },
    ...{ months: {}, folders: {}, authorCommits: {} },
    ...{ monthLines: {}, folderLines: {} },
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('logArgs', () => {
    it('should read first-parent merge diffs without renames at the scanned head', () => {
      const args = logArgs('abc')
      expect(args).toEqual(
        expect.arrayContaining([
          'log',
          '--no-renames',
          '--diff-merges=first-parent',
          '--numstat',
          '--date=format:%Y-%m',
        ]),
      )
      expect(args.at(-1)).toBe('abc')
    })
  })

  describe('parseLog', () => {
    it('should read commits, identities, binary files and quoted paths', () => {
      const output = [
        record +
          'c1' +
          field +
          'Sam@Example.com' +
          field +
          'Sam' +
          field +
          '2026-01\n',
        '2\t1\tsrc/a.ts\n-\t-\tlogo.png\n"tab\\there"\n',
        '1\t0\t"tab\\there"\n\n',
        record + 'c2' + field + field + 'Bot' + field + '2026-02\n',
      ].join('')
      expect(parseLog(output)).toEqual([
        {
          id: 'c1',
          author: 'sam@example.com',
          month: '2026-01',
          files: [
            { path: 'src/a.ts', added: 2, deleted: 1 },
            { path: 'logo.png', added: 0, deleted: 0 },
            { path: 'tab\there', added: 1, deleted: 0 },
          ],
        },
        { id: 'c2', author: 'Bot', month: '2026-02', files: [] },
      ])
    })

    it('should leave the columns of a short header empty', () => {
      expect(parseLog(record + 'c3')).toEqual([
        { id: 'c3', author: '', month: '', files: [] },
      ])
    })
    it('should return nothing for empty output', () => {
      expect(parseLog('')).toEqual([])
    })
  })

  describe('folderOf', () => {
    it.each([
      ['README.md', 1, '(root)'],
      ['src/app/a.ts', 1, 'src'],
      ['src/app/a.ts', 2, 'src/app'],
    ] as const)('should group %s at depth %i as %s', (path, depth, folder) => {
      expect(folderOf(path, depth)).toBe(folder)
    })
  })

  describe('figuresOf', () => {
    it('should count each commit once per month, author and folder', () => {
      const files = [
        { path: 'src/a.ts', added: 2, deleted: 1 },
        { path: 'src/b.ts', added: 1, deleted: 0 },
      ]
      expect(
        figuresOf(
          [
            { id: 'c1', author: 'a', month: '2026-01', files },
            { id: 'c2', author: 'a', month: '2026-01', files: [] },
          ],
          1,
        ),
      ).toEqual({
        ...{ commits: 2, authors: 1, files: 2, added: 3, deleted: 1 },
        months: { '2026-01': 2 },
        folders: { src: 1 },
        authorCommits: { a: 2 },
        monthLines: { '2026-01': 4 },
        folderLines: { src: 4 },
      })
    })

    it('should return zeros for no commits', () => {
      expect(figuresOf([], 1)).toEqual(none)
    })
  })

  describe('reportFigures', () => {
    it('should total a report through the dashboard summary', () => {
      const commit = analyze({
        ...{ id: 'c1', parents: [], name: 'A', email: 'A@example.com' },
        ...{ date: '2026-01-02T00:00:00+00:00', subject: 'feat: add' },
        message: '',
        diff: '',
        files: [{ path: 'src/a.ts', added: 3, deleted: 1, binary: false }],
      })
      expect(reportFigures({ commits: [commit] })).toEqual({
        ...{ commits: 1, authors: 1, files: 1, added: 3, deleted: 1 },
        months: { '2026-01': 1 },
        folders: { src: 1 },
        authorCommits: { 'a@example.com': 1 },
        monthLines: { '2026-01': 4 },
        folderLines: { src: 4 },
      })
    })
  })

  describe('differences', () => {
    it('should find nothing when the figures agree', () => {
      expect(differences(none, none)).toEqual([])
    })

    it('should list totals and labels that differ on either side', () => {
      const git = { ...none, commits: 2, months: { '2026-01': 2 } }
      const report = {
        ...none,
        commits: 1,
        folders: { src: 1 },
        folderLines: { src: 3 },
      }
      expect(differences(git, report)).toEqual([
        'commits: Git 2, report 1',
        'months 2026-01: Git 2, report 0',
        'folders src: Git 0, report 1',
        'folderLines src: Git 0, report 3',
      ])
    })
  })
})
