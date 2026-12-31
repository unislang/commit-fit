/** @file Test the AI package entry point. */

import { describe, it, expect } from 'vitest'
import { compatibleModel, reviewer } from './index.js'
import { reviewer as patchReviewer } from './mastra/agents/patch-reviewer.js'
import { compatibleModel as modelFactory } from './model-provider.js'

describe('index.ts', () => {
  describe('reviewer', () => {
    it('should expose the patch reviewer', () => {
      expect(reviewer).toBe(patchReviewer)
    })
  })

  describe('compatibleModel', () => {
    it('should expose the model factory', () => {
      expect(compatibleModel).toBe(modelFactory)
    })
  })
})
