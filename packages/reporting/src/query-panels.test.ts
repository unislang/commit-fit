/** @file Check lazy panel projections for an empty inventory. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { defaults } from '@commit-fit/domain'
import { panels, fileEntries } from './query-panels.js'
describe('query-panels.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('fileEntries', () => {
    it('should leave an empty inventory empty', () => {
      expect(fileEntries([])).toEqual([])
    })
  })
  describe('panels', () => {
    it('should resolve only the requested index for the priority panel', () => {
      const flagged = vi.fn().mockReturnValue([])
      const other = vi.fn()
      const report = {
        repo: 'repo',
        head: 'tip',
        generated: 'now',
        provider: 'offline',
        commits: [],
        profiles: [],
      }
      expect(
        panels.priority({
          report,
          policy: defaults.reporting,
          commits: [],
          ids: new Set(),
          flagged,
          files: other,
          fileRows: other,
          connections: other,
          observed: other,
          evidence: other,
          markers: other,
          experiments: other,
        }),
      ).toEqual([])
      expect(flagged).toHaveBeenCalledExactlyOnceWith()
      expect(other).toHaveBeenCalledTimes(0)
    })
  })
})
