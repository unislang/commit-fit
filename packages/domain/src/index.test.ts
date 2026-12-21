/** @file Test domain exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('exports', () => {
    it('should expose the domain workspace API', () => {
      for (const name of [
        'reportSchema',
        'reviewSchema',
        'matchesSearch',
        'bucket',
      ])
        expect(api).toHaveProperty(name)
    })
  })
})
