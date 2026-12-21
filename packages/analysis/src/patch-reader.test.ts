/** @file Check exact hunk offsets and truncation independently of the model. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { patchReader } from './patch-reader.js'
describe('patch-reader.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('patchReader', () => {
    it('should retain the sentinel and keep measuring lines beyond it', () => {
      const reader = patchReader(
        [{ path: 'a.ts', binary: false, added: 2, deleted: 1 }],
        3,
      )
      for (const line of [
        'diff --git a/a.ts b/a.ts',
        '@@ -4,3 +5,4 @@',
        '-old',
        '+const x=1',
        ' context',
        '+end',
      ])
        reader.accept(line)
      expect(reader.result().diff).toBe('diff')
      expect(reader.result().symbols).toEqual(['x'])
      expect(reader.result().files[0]?.ranges).toEqual([
        { oldStart: 4, newStart: 5, added: 1, deleted: 1 },
        { oldStart: 6, newStart: 7, added: 1, deleted: 0 },
      ])
    })
    it('should reject an orphan hunk and ignore text outside hunks', () => {
      const reader = patchReader([], 100)
      reader.accept('+++ b/path')
      expect(reader.result().files).toEqual([])
      reader.accept('@@ -0,0 +1 @@')
      expect(() => {
        reader.accept('+oops')
      }).toThrow('Unmatched patch file')
    })
  })
})
