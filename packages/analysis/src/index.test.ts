/** @file Test analysis exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('exports', () => {
    it('should expose the analysis workspace API', () => {
      for (const name of ['analyze', 'compile', 'clean'])
        expect(api).toHaveProperty(name)
    })
  })
})
