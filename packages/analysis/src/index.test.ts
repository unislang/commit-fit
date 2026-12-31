/** @file Test analysis exports. */

import { describe, it, expect } from 'vitest'
import * as api from './index.js'

describe('index.ts', () => {
  describe('exports', () => {
    it('should expose the analysis workspace API', () => {
      for (const name of ['analyze', 'compile', 'clean'])
        expect(api).toHaveProperty(name)
    })
  })
})
