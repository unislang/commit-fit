/** @file Test the scan command entry point. */

import { describe, expect, it } from 'vitest'
import { registerScan as registered } from './command.js'
import { registerScan } from './index.js'

describe('index.ts', () => {
  describe('registerScan', () => {
    it('should expose the scan registration', () => {
      expect(registerScan).toBe(registered)
    })
  })
})
