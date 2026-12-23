/** @file Test replay package exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { replay } from './index.js'
import { replay as runExperiment } from './replay.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('exports', () => {
    it('should export the experiment runner', () => {
      expect(replay).toBe(runExperiment)
    })
  })
})
