/** @file Test indexing revisions by the time they landed. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { revision } from './commit.fixtures.js'
import { commitTimes } from './commit-time.js'

describe('commit-time.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('commitTimes', () => {
    it('should prefer the commit time over the author date', () => {
      const times = commitTimes([
        revision('a', '2025-01-01T00:00:00Z'),
        revision('b', '2025-01-01T00:00:00Z', [], {
          committedAt: '2025-03-01T00:00:00Z',
        }),
      ])

      expect([...times]).toEqual([
        ['a', Date.UTC(2025, 0, 1)],
        ['b', Date.UTC(2025, 2, 1)],
      ])
    })

    it('should keep an unreadable date as NaN', () => {
      expect(commitTimes([revision('a', 'unknown')]).get('a')).toBeNaN()
    })

    it('should return an empty lookup without revisions', () => {
      expect(commitTimes([]).size).toBe(0)
    })
  })
})
