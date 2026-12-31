/** @file Test the analyzed commit shared by the complexity tests. */

import { describe, expect, it } from 'vitest'
import { changedCommit } from './complexity.fixtures.js'

describe('complexity.fixtures.ts', () => {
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
