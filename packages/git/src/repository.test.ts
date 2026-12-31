/** @file Test real Git history, bounded blob reads and branch creation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { analyze, compile } from '@commit-fit/analysis'

describe('repository.ts', () => {
  /**
   * Choose synthetic standard output for a Git command.
   * @param args - Git arguments.
   * @param authors - Output of the author log.
   * @returns Malformed object data, the author log or a revision ID.
   */
  function output(args: string[], authors: string) {
    if (args.includes('cat-file')) return 'invalid'
    return args.includes('log') ? authors : 'abc'
  }

  /**
   * Answer as a shallow boundary whose object still records a hidden parent.
   * @param args - Git arguments.
   * @returns Metadata without parents, the raw commit or a revision ID.
   */
  function boundary(args: string[]) {
    if (args.includes('show'))
      return ['', 'A', 'a@example.org', 'authored', 'committed', 's', 'm'].join(
        '\0',
      )
    return args.includes('cat-file') ? 'tree t\nparent def\n\nm' : 'abc'
  }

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
          stdout: Buffer.from(output(args, authors)),
          status: Number(['show', 'fail'].every((arg) => args.includes(arg))),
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
    it('should report the recorded parents of a shallow boundary without a diff', async () => {
      vi.resetModules()
      const spawnSync = vi.fn((_command: string, args: string[]) => ({
        stdout: Buffer.from(boundary(args)),
        status: 0,
        stderr: Buffer.alloc(0),
      }))
      vi.doMock('node:child_process', () => ({ spawnSync }))
      const { repository: create } = await import('./repository.js')
      expect(create('.').inspect('abc')).toEqual({
        id: 'abc',
        parents: ['def'],
        name: 'A',
        email: 'a@example.org',
        date: 'authored',
        committedAt: 'committed',
        subject: 's',
        message: 'm',
        files: [],
        diff: '',
        diffUnavailable: 'shallow',
      })
      expect(spawnSync).toHaveBeenCalledTimes(3)
      expect(spawnSync).toHaveBeenLastCalledWith(
        'git',
        ['--no-replace-objects', 'cat-file', 'commit', 'abc'],
        expect.objectContaining({ cwd: '.' }),
      )
      vi.doUnmock('node:child_process')
    })
  })
})
