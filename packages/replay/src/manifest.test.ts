/** @file Test manifest validation against local Git history. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mappedRevisions } from './manifest.js'

describe('manifest.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('mappedRevisions', () => {
    it('should require a nonempty task mapping with full Git object IDs', () => {
      expect(() => mappedRevisions('\n', 'empty')).toThrow(
        'No commits mapped to task empty',
      )
      expect(() => mappedRevisions('notes', 'invalid')).toThrow(
        'Invalid commit mapping',
      )
      expect(mappedRevisions('b'.repeat(64) + '\n', 'long')).toEqual([
        'b'.repeat(64),
      ])
    })
  })
})
