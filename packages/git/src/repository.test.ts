/** @file Test real Git history, bounded blob reads and branch creation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze, compile } from '@commit-fit/analysis'

describe('repository.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('repository', () => {
    it('should reject missing git metadata, malformed commit objects and empty errors', async () => {
      vi.resetModules()
      let authors = 'abc'
      vi.doMock('node:child_process', () => ({
        /**
         * Simulate malformed responses and process failures.
         * @param _command - Executable name.
         * @param args - Git arguments.
         * @returns Synthetic process result.
         */
        spawnSync: (_command: string, args: string[]) => ({
          stdout: Buffer.from(
            args.includes('cat-file')
              ? 'invalid'
              : args.includes('log')
                ? authors
                : 'abc',
          ),
          status: args.includes('show') && args.includes('fail') ? 1 : 0,
          stderr: Buffer.alloc(0),
        }),
      }))
      const { repository: create } = await import('./repository.js')
      const git = create('.')
      expect(() => git.inspect('abc')).toThrow('Invalid commit metadata')
      expect(() => git.inspect('fail')).toThrow('Git failed')
      const report = {
        head: 'abc',
        repo: 'test',
        generated: 'now',
        provider: 'offline',
        ...compile([
          analyze({
            id: 'abc',
            subject: 'feat(ui): add widget',
            message: '',
            name: 'A',
            email: 'a',
            parents: [],
            files: [],
            diff: '',
            date: 'now',
          }),
        ]),
      }
      expect(() => git.resolveAuthors(report.commits)).toThrow(
        'author metadata',
      )
      authors = 'abc\0Test\0\0'
      expect(git.resolveAuthors(report.commits)[0]).toMatchObject({
        name: 'Test',
        email: '',
        author: 'Test',
      })
      expect(() => git.rewrite(report)).toThrow('Malformed commit')
      vi.doUnmock('node:child_process')
    })
  })
})
