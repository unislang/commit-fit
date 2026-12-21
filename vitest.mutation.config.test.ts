/** @file Verify the vitest configuration contract. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import config from './vitest.mutation.config.js'
describe('vitest.mutation.config.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('configuration', () => {
    it('should retain the intended verification policy', () => {
      expect(config.test?.include).toContain(
        'packages/domain/src/paired.test.ts',
      )
    })
  })
})
