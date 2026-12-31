/** @file Test bounded source batches, oversized objects and buffer splits. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaults } from '@commit-fit/domain'
import type { Connection, GitRawRun, GitRun } from './connection.js'
import { sources } from './source-batches.js'

describe('source-batches.ts', () => {
  const gitRaw = vi.fn<GitRawRun>()
  const root = { id: 'c1', parents: [] }

  /**
   * Bind the mocked runner to a connection with a chosen process buffer.
   * @param maxBuffer - Process output limit in bytes.
   * @returns Connection that records batch requests.
   */
  function bind(maxBuffer: number): Connection {
    return {
      head: 'c1',
      cwd: '/repo',
      options: { ...defaults.git, maxBuffer },
      git: vi.fn<GitRun>(),
      gitRaw,
    }
  }

  /**
   * Queue one Git response for each expected batch command.
   * @param outputs - Standard output texts in call order.
   */
  function respond(...outputs: string[]) {
    outputs.forEach((output) => gitRaw.mockReturnValueOnce(Buffer.from(output)))
  }

  beforeEach(vi.resetAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('sources', () => {
    it('should return no pairs without paths', () => {
      expect(sources(bind(1024), root, [])).toEqual(new Map())
      expect(gitRaw).toHaveBeenCalledTimes(0)
    })
    it('should reject a path that breaks batch framing', () => {
      expect(() => sources(bind(1024), root, ['a\nb'])).toThrow(
        'Invalid Git batch path',
      )
      expect(() => sources(bind(1024), root, ['a\0b'], 8)).toThrow(
        'Invalid Git batch path',
      )
      expect(gitRaw).toHaveBeenCalledTimes(0)
    })
    it('should read parent and current sources in one unbounded batch', () => {
      respond('a blob 1\nx\nb blob 1\ny\n')
      const patch = { id: 'c2', parents: ['c1', 'c0'] }
      expect(sources(bind(1024), patch, ['f'])).toEqual(
        new Map([['f', { before: 'x', after: 'y' }]]),
      )
      expect(gitRaw).toHaveBeenCalledExactlyOnceWith(
        ['cat-file', '--batch'],
        Buffer.from('c1:f\nc2:f\n'),
      )
    })
    it('should drop oversized objects and read the remaining paths', () => {
      respond('a blob 5\nb blob 1\n', 'b blob 1\n', 'b blob 1\ny\n')
      expect(sources(bind(1024), root, ['big', 'ok'], 2)).toEqual(
        new Map([['ok', { before: '', after: 'y' }]]),
      )
      expect(gitRaw.mock.calls).toEqual([
        [['cat-file', '--batch-check'], Buffer.from('c1:big\nc1:ok\n')],
        [['cat-file', '--batch-check'], Buffer.from('c1:ok\n')],
        [['cat-file', '--batch'], Buffer.from('c1:ok\n')],
      ])
    })
    it('should return no pairs when every object is oversized', () => {
      respond('a blob 5\n')
      expect(sources(bind(1024), root, ['big'], 2)).toEqual(new Map())
      expect(gitRaw).toHaveBeenCalledExactlyOnceWith(
        ['cat-file', '--batch-check'],
        Buffer.from('c1:big\n'),
      )
    })
    it('should split a batch that exceeds the process buffer', () => {
      respond(
        'a blob 1\nb blob 1\n',
        'a blob 1\n',
        'a blob 1\nx\n',
        'b blob 1\n',
        'b blob 1\ny\n',
      )
      expect(sources(bind(150), root, ['a', 'b'], 8)).toEqual(
        new Map([
          ['a', { before: '', after: 'x' }],
          ['b', { before: '', after: 'y' }],
        ]),
      )
      expect(gitRaw).toHaveBeenCalledTimes(5)
      expect(gitRaw).toHaveBeenLastCalledWith(
        ['cat-file', '--batch'],
        Buffer.from('c1:b\n'),
      )
    })
    it('should skip a single path that alone exceeds the process buffer', () => {
      respond('a blob 1\n')
      expect(sources(bind(50), root, ['a'], 8)).toEqual(new Map())
      expect(gitRaw).toHaveBeenCalledTimes(1)
    })
  })
})
