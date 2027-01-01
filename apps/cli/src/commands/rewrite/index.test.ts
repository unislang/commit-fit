/** @file Test the rewrite command entry point. */

import { describe, expect, it } from 'vitest'
import { registerRewrite as registered } from './command.js'
import { registerRewrite } from './index.js'

describe('index.ts', () => {
  describe('registerRewrite', () => {
    it('should expose the rewrite registration', () => {
      expect(registerRewrite).toBe(registered)
    })
  })
})
