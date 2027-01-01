/** @file Test the one-line file changes and the analyzed commit shared by the analysis tests. */

import { describe, expect, it } from 'vitest'
import { changedCommit, touched } from './complexity.fixtures.js'

describe('complexity.fixtures.ts', () => {
  describe('touched', () => {
    it('should add one line to each path and delete none by default', () => {
      expect(touched(['a.ts', 'b.py'])).toEqual([
        { path: 'a.ts', added: 1, deleted: 0, binary: false },
        { path: 'b.py', added: 1, deleted: 0, binary: false },
      ])
    })

    it('should delete the given number of lines from each path', () => {
      expect(touched(['a.ts'], 2)).toEqual([
        { path: 'a.ts', added: 1, deleted: 2, binary: false },
      ])
    })

    it('should list nothing without paths', () => {
      expect(touched([])).toEqual([])
    })
  })

  describe('changedCommit', () => {
    it('should change one line in each path, in the given order', () => {
      const commit = changedCommit('a.ts', 'b.py')
      expect(commit.id).toBe('abc')
      expect(
        commit.files.map(({ path, added, deleted }) => [path, added, deleted]),
      ).toEqual([
        ['a.ts', 1, 1],
        ['b.py', 1, 1],
      ])
    })

    it('should build a commit without files or complexity readings', () => {
      const commit = changedCommit()
      expect(commit.files).toEqual([])
      expect(commit.complexity).toBeUndefined()
    })
  })
})
