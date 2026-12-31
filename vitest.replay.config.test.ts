/** @file Verify the vitest configuration contract. */
import { describe, it, expect } from 'vitest'
import config from './vitest.replay.config.js'
describe('vitest.replay.config.ts', () => {
  describe('configuration', () => {
    it('should run only the replay suite with an extended timeout', () => {
      expect(config.test).toMatchObject({
        include: ['apps/cli/src/commands/replay.e2e.test.ts'],
        testTimeout: 90000,
      })
    })
    it('should clear and restore mocks before every replay test', () => {
      expect(config.test).toMatchObject({
        clearMocks: true,
        restoreMocks: true,
      })
    })
  })
})
