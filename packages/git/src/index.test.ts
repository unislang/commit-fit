/** @file Test Git package exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('exports', () => {
    it('should expose the git workspace API', () => {
      for (const name of ['repository', 'planRewrite', 'validateTitle'])
        expect(api).toHaveProperty(name)
    })
  })
})
