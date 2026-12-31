/** @file Test in-memory trial tools and edit permissions. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { trialFiles } from './trial-files.js'

describe('trial-files.ts', () => {
  /**
   * Require the implementation of a tool that Mastra declares as optional.
   * @param execute - Tool implementation, when defined.
   * @returns The implementation.
   * @throws When the tool cannot be executed.
   */
  function runnable<T>(execute: T | undefined): T {
    if (execute === undefined) throw Error('Expected an executable tool')
    return execute
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('trialFiles', () => {
    it('should restrict changes to approved paths', async () => {
      const files = new Map([['check.ts', 'validation']])
      const tools = trialFiles(files, ['app.ts'])
      const read = runnable(tools.readFile.execute)
      const write = runnable(tools.writeFile.execute)
      expect(await read({ path: 'check.ts' })).toEqual({
        content: 'validation',
      })
      expect(await write({ path: 'check.ts', content: null })).toEqual({
        saved: false,
      })
      expect(await write({ path: 'app.ts', content: '' })).toEqual({
        saved: true,
      })
      expect(await read({ path: 'app.ts' })).toEqual({ content: '' })
      expect(await write({ path: 'app.ts', content: null })).toEqual({
        saved: true,
      })
      expect(await read({ path: 'app.ts' })).toEqual({ content: null })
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
