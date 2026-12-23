/** @file Verify the uninstrumented entry only forwards the measured configuration. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import config from './vitest.config.js'
import workspace from './scripts/test-config.js'
describe('vitest.config.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('configuration', () => {
    it('should load the tested workspace configuration', () => {
      expect(config).toBe(workspace)
    })
  })
})
