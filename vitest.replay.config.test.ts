/** @file Verify the vitest configuration contract. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import config from './vitest.replay.config.js'
describe('vitest.replay.config.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('configuration', () => {
    it('should run only the replay suite with an extended timeout', () => {
      expect(config.test).toMatchObject({
        include: ['apps/cli/src/commands/replay.e2e.test.ts'],
        testTimeout: 90000,
      })
    })
  })
})
