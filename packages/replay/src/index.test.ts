/** @file Test replay package exports. */

import { describe, it, expect } from 'vitest'
import { replay } from './index.js'
import { replay as runExperiment } from './replay.js'

describe('index.ts', () => {
  describe('replay', () => {
    it('should export the experiment runner', () => {
      expect(replay).toBe(runExperiment)
    })
  })
})
