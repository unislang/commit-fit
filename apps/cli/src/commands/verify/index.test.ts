/** @file Test the verify command entry point. */

import { describe, expect, it } from 'vitest'
import { registerVerify as registered } from './command.js'
import { registerVerify } from './index.js'

describe('index.ts', () => {
  describe('registerVerify', () => {
    it('should expose the verify registration', () => {
      expect(registerVerify).toBe(registered)
    })
  })
})
