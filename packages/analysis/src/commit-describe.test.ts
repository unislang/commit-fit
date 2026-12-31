/** @file Test conventional titles, dimensions and summaries of analyzed commits. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangedFile, Commit, Patch, Review } from '@commit-fit/domain'
import {
  clean,
  describe as describeCommit,
  firstText,
  summarize,
} from './commit-describe.js'

describe('commit-describe.ts', () => {
  const review: Review = {
    type: 'perf',
    description: ' cache  lookups ',
    feature: ' Lookup ',
    summary: 'Caches lookups.',
    findings: [],
  }

  /**
   * Build a classified file in one area.
   * @param path - Repository path.
   * @param area - Reporting area.
   * @returns A changed file in the folder of its first segment.
   */
  function file(path: string, area: string): ChangedFile {
    const folder = path.split('/').slice(0, 1).join('')
    return {
      path,
      area,
      folder,
      added: 1,
      deleted: 0,
      binary: false,
      ranges: [],
    }
  }

  /**
   * Build patch metadata for a subject.
   * @param subject - First line of the message.
   * @param message - Complete message.
   * @param parents - Parent revisions.
   * @returns A patch without files or diff.
   */
  function patch(subject: string, message: string, parents: string[]): Patch {
    const author = { name: 'A', email: 'a@example.org', date: '2025-01-01' }
    return {
      ...author,
      id: 'a',
      parents,
      subject,
      message,
      files: [],
      diff: '',
    }
  }

  /**
   * Build a commit holding the given files.
   * @param files - Classified files.
   * @returns A commit with fixed churn.
   */
  function commit(files: ChangedFile[]): Commit {
    return {
      ...patch('s', '', []),
      ...{ type: 'chore', scope: 'repo', feature: 'repo', title: 't' },
      ...{ tags: [], summary: '', links: [], findings: [], reviewed: 'rules' },
      author: 'a@example.org',
      files,
      added: 7,
      deleted: 2,
    }
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('clean', () => {
    it('should replace control characters and collapse whitespace', () => {
      expect(clean(' a\u0000b\n\tc d ')).toBe('a b c d')
    })
  })

  describe('firstText', () => {
    it.each([
      [['', undefined, 'b', 'c'], 'b'],
      [['', undefined], 'fallback'],
      [[], 'fallback'],
    ])('should select from %j', (candidates, expected) => {
      expect(firstText('fallback', ...candidates)).toBe(expected)
    })
  })

  describe('describe', () => {
    it.each([
      ['Revert "x"', [], 'revert'],
      ['regressed output', [], 'regression'],
      ['hotfix login', [], 'fix'],
      ['broken build', [], 'defect'],
      ['speed up scan', [], 'perf'],
      ['refactoring', [], 'refactor'],
      ['update cases', [file('a.test.ts', 'Tests')], 'test'],
      ['update guide', [file('a.md', 'Docs')], 'docs'],
      ['update pins', [file('go.mod', 'Tooling')], 'build'],
      ['add parser', [file('a.ts', 'Product')], 'feat'],
      ['tidy', [file('a.ts', 'Product'), file('a.md', 'Docs')], 'chore'],
      ['tidy', [], 'chore'],
    ] as const)('should infer %s with %j as %s', (subject, files, type) => {
      const result = describeCommit(patch(subject, '', ['p']), [...files], {
        scope: 'repo',
      })

      expect(result.type).toBe(type)
    })

    it('should keep an explicit prefix, scope and breaking marker', () => {
      const input = patch('Fix(API.v2)!: handle nulls', '', ['p'])

      expect(
        describeCommit(input, [], { scope: 'src', feature: 'core' }),
      ).toEqual({
        type: 'fix',
        scope: 'api.v2',
        feature: 'API.v2',
        title: 'fix(api.v2)!: handle nulls',
      })
    })

    it('should mark a breaking trailer and keep an unknown prefix as text', () => {
      const input = patch('wip: add api', 'wip\n\nBREAKING CHANGE: api', ['p'])

      expect(
        describeCommit(input, [], { scope: 'Src Dir', feature: 'core' }),
      ).toEqual({
        type: 'feat',
        scope: 'srcdir',
        feature: 'core',
        title: 'feat(srcdir)!: wip: add api',
      })
    })

    it('should prefer the configured feature and the model labels', () => {
      const input = patch('tidy', '', ['p'])
      const shared = { scope: 'billing', configured: 'Billing' }

      expect(describeCommit(input, [], shared, review)).toEqual({
        type: 'perf',
        scope: 'billing',
        feature: 'Billing',
        title: 'perf(billing): cache lookups',
      })
      expect(describeCommit(input, [], { scope: 'repo' }, review).feature).toBe(
        'Lookup',
      )
    })

    it('should label several parents as a merge and fall back to the scope', () => {
      const input = patch('feat: ', '', ['p', 'q'])

      expect(describeCommit(input, [], { scope: '!!' }, null)).toEqual({
        type: 'merge',
        scope: 'repo',
        feature: 'repo',
        title: 'merge(repo): update repo',
      })
    })
  })

  describe('summarize', () => {
    it('should describe an empty change', () => {
      expect(summarize(commit([]), ['x'])).toBe('Empty change.')
    })

    it('should list up to three paths and five symbols', () => {
      const files = ['a.ts', 'b.ts', 'c.ts', 'd.ts'].map((p) => file(p, 'P'))

      expect(summarize(commit(files), ['a', 'b', 'c', 'd', 'e', 'f'])).toBe(
        'Changed a.ts, b.ts, c.ts and 1 more (+7 / −2). Added or edited a, b, c, d, e.',
      )
      expect(summarize(commit(files.slice(0, 1)), [])).toBe(
        'Changed a.ts (+7 / −2).',
      )
    })

    it('should rank the three largest folders of a large change', () => {
      const paths = ['b/1', 'b/2', 'a/1', 'a/2', 'c/1', 'd/1', 'e/1']
      const files = paths.map((p) => file(p, 'P'))

      expect(summarize(commit(files), ['x'])).toBe(
        'Changed 7 files in 5 folder groups (+7 / −2). Most files in a (2), b (2), c (1).',
      )
    })
  })
})
