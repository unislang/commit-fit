/** @file Test the AI package entry point. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { compatibleModel, reviewer } from './index.js'
import { reviewer as patchReviewer } from './mastra/agents/patch-reviewer.js'
import { compatibleModel as modelFactory } from './model-provider.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('reviewer', () => {
    it('should expose the patch reviewer and the model factory', () => {
      expect(reviewer).toBe(patchReviewer)
      expect(compatibleModel).toBe(modelFactory)
    })
  })
})
