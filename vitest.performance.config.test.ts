/** @file Verify the vitest configuration contract. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import config from './vitest.performance.config.js'
describe('vitest.performance.config.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('configuration', () => {
    it('should retain the intended verification policy', () => {
      expect(config.test?.include).toEqual([
        'scripts/report-performance.test.ts',
      ])
    })
  })
})
