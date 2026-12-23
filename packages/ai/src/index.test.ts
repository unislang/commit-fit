/** @file Test the AI package entry point. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('exports', () => {
    it('should expose the ai workspace API', () => {
      for (const name of ['reviewer']) expect(api).toHaveProperty(name)
    })
  })
})
