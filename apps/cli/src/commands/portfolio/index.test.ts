/** @file Test the portfolio command entry point. */

import { describe, expect, it } from 'vitest'
import { registerPortfolio as registered } from './command.js'
import { registerPortfolio } from './index.js'

describe('index.ts', () => {
  describe('registerPortfolio', () => {
    it('should expose the portfolio registration', () => {
      expect(registerPortfolio).toBe(registered)
    })
  })
})
