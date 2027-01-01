/** @file Test the impact command entry point. */

import { describe, expect, it } from 'vitest'
import { registerImpact as registered } from './command.js'
import { registerImpact } from './index.js'

describe('index.ts', () => {
  describe('registerImpact', () => {
    it('should expose the impact registration', () => {
      expect(registerImpact).toBe(registered)
    })
  })
})
