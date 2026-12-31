/** @file Test diff arguments, streamed patch lines and process failures. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { defaults } from '@commit-fit/domain'
import type { Connection, GitRawRun, GitRun } from './connection.js'

describe('patch-stream.ts', async () => {
  const spawn = vi.fn()

  vi.doMock('node:child_process', () => ({ spawn }))

  const { diffArgs, streamDiff } = await import('./patch-stream.js')

  const base = [
    'diff-tree',
    '--no-commit-id',
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--no-color',
    '--root',
    '-r',
  ]
  const patch = { id: 'c2', parents: ['c1', 'c0'] }
  const ctx: Connection = {
    head: 'c2',
    cwd: '/repo',
    options: { ...defaults.git, executable: 'git-test', context: 2 },
    git: vi.fn<GitRun>(),
    gitRaw: vi.fn<GitRawRun>(),
  }

  /**
   * Start a synthetic Git process whose streams the test controls.
   * @returns Process double returned by the mocked spawn.
   */
  function start() {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: vi.fn(),
    })
    spawn.mockReturnValue(child)
    return child
  }

  afterAll(() => {
    vi.doUnmock('node:child_process')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('diffArgs', () => {
    it('should compare against the first parent only', () => {
      expect(diffArgs('c2', ['c1', 'c0'])).toEqual([...base, 'c1', 'c2'])
    })
    it('should diff a root commit against the empty tree', () => {
      expect(diffArgs('c1', [])).toEqual([...base, 'c1'])
    })
  })

  describe('streamDiff', () => {
    it('should skip a revision whose diff is unavailable', async () => {
      const accept = vi.fn()
      await streamDiff(ctx, { ...patch, diffUnavailable: 'shallow' }, accept)
      expect(spawn).toHaveBeenCalledTimes(0)
      expect(accept).toHaveBeenCalledTimes(0)
    })
    it('should pass each line to the consumer and close standard input', async () => {
      const child = start()
      const accept = vi.fn()
      const done = streamDiff(ctx, patch, accept)
      child.stdout.end('one\r\ntwo\n')
      child.emit('close', 0)
      await done
      expect(accept.mock.calls).toEqual([['one'], ['two']])
      expect(child.stdin.writableEnded).toBe(true)
      expect(spawn).toHaveBeenCalledExactlyOnceWith(
        'git-test',
        ['--no-replace-objects', ...base, 'c1', 'c2', '-p', '-U2'],
        { cwd: '/repo', windowsHide: true },
      )
    })
    it.each([
      [['  fatal: bad revision\n'], 'fatal: bad revision'],
      [[' '], 'Patch read failed'],
      [['x'.repeat(4096), 'ignored'], 'x'.repeat(4096)],
    ])('should report diagnostics %#', async (chunks, message) => {
      const child = start()
      const done = streamDiff(ctx, patch, vi.fn())
      chunks.forEach((chunk) => child.stderr.write(chunk))
      child.stdout.end()
      child.emit('close', 1)
      await expect(done).rejects.toThrow(Error(message))
      expect(child.kill).toHaveBeenCalledTimes(0)
    })
    it('should stop Git when the consumer fails', async () => {
      const child = start()
      const done = streamDiff(ctx, patch, () => {
        throw Error('parser')
      })
      child.stdout.end('one\n')
      await expect(done).rejects.toThrow('parser')
      expect(child.kill).toHaveBeenCalledExactlyOnceWith()
    })
    it('should reject when the process cannot start', async () => {
      const child = start()
      const done = streamDiff(ctx, patch, vi.fn())
      child.stdout.end()
      child.emit('error', Error('spawn ENOENT'))
      await expect(done).rejects.toThrow('spawn ENOENT')
    })
  })
})
