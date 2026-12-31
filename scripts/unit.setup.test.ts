/** @file Verify the Vitest entry loads isolation before evaluating source imports. */
import { describe, it, expect } from 'vitest'
import { fs } from 'memfs'
describe('unit.setup.ts', () => {
  describe('setup', () => {
    it('should install process and filesystem replacements', async () => {
      expect(await import('node:child_process')).toEqual({})
      expect((await import('node:fs')).default).toBe(fs)
    })
  })
})
