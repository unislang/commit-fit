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
    it('should keep both sections of a type change on one file', () => {
      const reader = patchReader(
        [
          { path: 'link.yml', binary: false, added: 1, deleted: 2 },
          { path: 'next.ts', binary: false, added: 1, deleted: 0 },
        ],
        1000,
      )
      for (const line of [
        'diff --git a/link.yml b/link.yml',
        'deleted file mode 100644',
        '@@ -1,2 +0,0 @@',
        '-a: 1',
        '-b: 2',
        'diff --git a/link.yml b/link.yml',
        'new file mode 120000',
        '@@ -0,0 +1 @@',
        '+../target.yml',
        'diff --git a/next.ts b/next.ts',
        '@@ -0,0 +1 @@',
        '+export {}',
      ])
        reader.accept(line)
      expect(reader.result().files).toEqual([
        {
          path: 'link.yml',
          ranges: [
            { oldStart: 1, newStart: 0, added: 0, deleted: 2 },
            { oldStart: 0, newStart: 1, added: 1, deleted: 0 },
          ],
        },
        {
          path: 'next.ts',
          ranges: [{ oldStart: 0, newStart: 1, added: 1, deleted: 0 }],
        },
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
