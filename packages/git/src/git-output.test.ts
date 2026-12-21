/** @file Test Git counter and byte framing errors. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { batchSizes, numstat, sourcePairs } from './git-output.js'

describe('git-output.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('numstat', () => {
    it('should retain literal path separators and rejects malformed counts', () => {
      expect(numstat('2\t0\tfoo\tbar')).toEqual({
        path: 'foo\tbar',
        added: 2,
        deleted: 0,
        binary: false,
      })
      expect(numstat('-\t-\tbin')).toEqual({
        path: 'bin',
        binary: true,
        added: 0,
        deleted: 0,
      })
      for (const row of [
        '1\t0',
        '2\t-\tfile',
        '-1\t0\tfile',
        '9007199254740992\t0\tfile',
      ])
        expect(() => numstat(row)).toThrow()
    })
  })

  describe('sourcePairs', () => {
    it('should distinguish absent revisions from truncated Git responses and counts bytes', () => {
      const sizes = Buffer.from('x:path with spaces missing\nabc blob 2\n')
      expect(batchSizes(sizes, 2)).toEqual([0, 2])
      expect(() => batchSizes(sizes, 1)).toThrow('Incomplete')
      expect(() => batchSizes(Buffer.from('abc blob 2'), 1)).toThrow(
        'Incomplete',
      )
      expect(
        sourcePairs(
          Buffer.concat([sizes, Buffer.from('é\n')]),
          ['file'],
          true,
        ).get('file'),
      ).toEqual({ before: '', after: 'é' })
      expect(
        sourcePairs(Buffer.from('abc blob 0\n\n'), ['file'], false).get('file'),
      ).toEqual({ before: '', after: '' })
      for (const text of [
        'abc blob 4\nok\n',
        'abc blob 0',
        'invalid\n',
        'abc blob 0\n\nunused',
      ])
        expect(() => sourcePairs(Buffer.from(text), ['file'], false)).toThrow()
    })
  })
})
