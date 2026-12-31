/** @file Verify the eslint configuration contract. */
import { describe, it, expect } from 'vitest'
import config from './eslint.config.js'
describe('eslint.config.ts', () => {
  describe('configuration', () => {
    it('should compose more than one block of rules', () => {
      expect(Array.isArray(config)).toBe(true)
      expect(config.length).toBeGreaterThan(1)
    })
  })
})
