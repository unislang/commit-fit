/** @file Check that later measurements are linked only along the tip's continuous linear history. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangedFile, Commit } from '@commit-fit/domain'
import { followups, named } from './review-history-followups.js'

describe('review-history-followups.ts', () => {
  const shell = {
    binary: false,
    ranges: [],
    area: 'Product',
    folder: '.',
    deleted: 1,
    added: 1,
  }
  const blank: Omit<Commit, 'id' | 'parents' | 'files'> = {
    reviewed: 'rules',
    links: [],
    findings: [],
    deleted: 1,
    added: 1,
    summary: '',
    feature: '',
    scope: '',
    title: '',
    type: 'chore',
    subject: '',
    author: 'dev',
    name: 'dev',
    email: '',
    date: 'today',
  }

  /**
   * Describe one measured function transition in a source file.
   * @param before - Score at the parent.
   * @param after - Score at the revision.
   * @param name - Parser label of the function.
   * @returns Changed file with a single measured function.
   */
  function measured(before: number, after: number, name = 'run'): ChangedFile {
    const score = { before, after, delta: after - before }
    return {
      ...shell,
      path: 'a.ts',
      complexity: { ...score, functions: [{ ...score, name }] },
    }
  }

  /**
   * Build a revision that changed the given files.
   * @param id - Fixture identifier.
   * @param parents - Ordered parent identifiers.
   * @param files - Files changed by the revision.
   * @returns Complete fixture record.
   */
  function revision(
    id: string,
    parents: string[],
    ...files: ChangedFile[]
  ): Commit {
    return { ...blank, id, parents, files }
  }

  /**
   * Build the index key of the fixture function at one revision.
   * @param id - Earlier revision identifier.
   * @param name - Parser label of the function.
   * @returns Key by revision, path and name.
   */
  function key(id: string, name = 'run') {
    return JSON.stringify([id, 'a.ts', name])
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('named', () => {
    it.each([
      ['run', true],
      ['Service.run', true],
      ['', true],
      ['(anonymous)', false],
      ['run #2', false],
    ] as const)('should classify %j as named: %s', (symbol, expected) => {
      expect(named(symbol)).toBe(expected)
    })
  })

  describe('followups', () => {
    it('should return an empty index without revisions', () => {
      expect(followups([]).size).toBe(0)
    })

    it('should carry the latest connected score back through a continuous series', () => {
      const later = followups([
        revision('a', ['root'], measured(5, 11)),
        revision('b', ['a'], measured(11, 9)),
        revision('c', ['b'], measured(9, 4)),
      ])
      expect([...later]).toEqual([
        [key('b'), { id: 'c', after: 4 }],
        [key('a'), { id: 'c', after: 4 }],
      ])
    })

    it('should ignore increases, removals, mismatched scores and anonymous functions', () => {
      const first = revision('a', ['root'], measured(5, 11))
      expect(
        followups([first, revision('b', ['a'], measured(11, 13))]).size,
      ).toBe(0)
      expect(
        followups([first, revision('b', ['a'], measured(11, 0))]).size,
      ).toBe(0)
      expect(
        followups([first, revision('b', ['a'], measured(10, 3))]).size,
      ).toBe(0)
      expect(
        followups([
          revision('a', ['root'], measured(5, 11, '(anonymous)')),
          revision('b', ['a'], measured(11, 4, '(anonymous)')),
        ]).size,
      ).toBe(0)
      expect(
        followups([
          revision('a', ['root'], measured(5, 0)),
          revision('b', ['a'], measured(0, 4)),
        ]).size,
      ).toBe(0)
    })

    it('should stop at a merge tip, a merge ancestor and a parent outside the scan', () => {
      const first = revision('a', ['root'], measured(5, 11))
      const lower = revision('b', ['a'], measured(11, 5))
      expect(
        followups([first, revision('m', ['a', 'x'], measured(11, 5))]).size,
      ).toBe(0)
      expect(
        followups([first, revision('c', ['other'], measured(11, 5))]).size,
      ).toBe(0)
      expect([
        ...followups([
          first,
          revision('m', ['a', 'x'], measured(11, 9)),
          revision('n', ['m'], measured(9, 5)),
        ]).keys(),
      ]).toEqual([])
      expect([...followups([first, lower]).keys()]).toEqual([key('a')])
    })

    it('should break continuity when an intermediate revision left the file unmeasured', () => {
      const gap = revision('gap', ['a'], {
        ...shell,
        path: 'a.ts',
        unmeasured: 'Unable to parse source',
      })
      const later = followups([
        revision('a', ['root'], measured(5, 11)),
        gap,
        revision('c', ['gap'], measured(11, 4)),
      ])
      expect(later.size).toBe(0)
    })
  })
})
