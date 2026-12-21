/** @file Verify the Vitest entry loads isolation before evaluating source imports. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { fs } from 'memfs'
describe('unit.setup.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('setup', () => {
    it('should install process and filesystem replacements', async () => {
      expect(await import('node:child_process')).toEqual({})
      expect((await import('node:fs')).default).toBe(fs)
    })
  })
})
