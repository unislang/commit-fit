/** @file Test in-memory trial tools and edit permissions. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { trialFiles } from './trial-files.js'

describe('trial-files.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('trialFiles', () => {
    it('should restrict changes to approved paths', async () => {
      const files = new Map([['check.ts', 'validation']])
      const { readFile, writeFile } = trialFiles(files, ['app.ts'])
      expect(await readFile.execute?.({ path: 'check.ts' })).toEqual({
        content: 'validation',
      })
      expect(
        await writeFile.execute?.({ path: 'check.ts', content: null }),
      ).toEqual({ saved: false })
      expect(
        await writeFile.execute?.({ path: 'app.ts', content: '' }),
      ).toEqual({
        saved: true,
      })
      expect(await readFile.execute?.({ path: 'app.ts' })).toEqual({
        content: '',
      })
      expect(
        await writeFile.execute?.({ path: 'app.ts', content: null }),
      ).toEqual({
        saved: true,
      })
      expect(await readFile.execute?.({ path: 'app.ts' })).toEqual({
        content: null,
      })
      expect([...files]).toEqual([['check.ts', 'validation']])
    })
    it('should omit file contents and paths from ordered write evidence', async () => {
      const writes: { slot: number; changed: boolean }[] = []
      const { writeFile } = trialFiles(new Map(), ['a', 'private'], writes)
      for (const [path, content] of [
        ['private', 'secret'],
        ['private', 'secret'],
        ['denied', 'deny'],
        ['a', null],
        ['private', null],
      ] as const)
        await writeFile.execute?.({ path, content })
      expect(writes).toEqual([
        { slot: 1, changed: true },
        { slot: 1, changed: false },
        { slot: 0, changed: false },
        { slot: 1, changed: true },
      ])
    })
  })
})
