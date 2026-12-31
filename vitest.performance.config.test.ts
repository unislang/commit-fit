/** @file Verify the vitest configuration contract. */
import { describe, it, expect } from 'vitest'
import config from './vitest.performance.config.js'
describe('vitest.performance.config.ts', () => {
  describe('configuration', () => {
    it('should run only the report benchmark', () => {
      expect(config.test?.include).toEqual([
        'scripts/report-performance.test.ts',
      ])
    })
    it('should clear and restore mocks before every performance test', () => {
      expect(config.test).toMatchObject({
        clearMocks: true,
        restoreMocks: true,
      })
    })
  })
})
