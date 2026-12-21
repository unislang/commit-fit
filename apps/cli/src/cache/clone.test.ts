/** @file Check fetch arguments without contacting a remote. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { refreshArgs } from './clone.js'
describe('clone.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('refreshArgs', () => {
    it.each([
      ['main', 'refs/heads/main'],
      [undefined, 'HEAD'],
    ])('should pin the requested ref %s', (branch, ref) => {
      const args = refreshArgs('cache', 'https://example.org/x.git', branch)
      expect(args).toContain(`+${ref}:refs/heads/scan`)
      expect(args).toContain('--atomic')
    })
    it.each(['bad:ref', 'a b', '*'])(
      'should reject unsafe refspec %s',
      (branch) => {
        expect(() => refreshArgs('cache', 'url', branch)).toThrow(
          'Invalid cache branch',
        )
      },
    )
  })
})
