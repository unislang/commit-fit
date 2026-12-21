/** @file Verify the vitest configuration contract. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import config from './vitest.config.js'
describe('vitest.config.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('configuration', () => {
    it('should retain the intended verification policy', () => {
      expect(config.test?.coverage?.thresholds).toMatchObject({
        perFile: true,
        lines: 95,
        functions: 95,
        branches: 95,
        statements: 95,
      })
      expect(config.test?.coverage?.include?.join()).toContain('mjs,cjs')
      expect(config.test?.projects).toHaveLength(2)
    })
  })
})
