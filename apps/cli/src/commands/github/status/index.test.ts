/** @file Test the GitHub status subcommand entry point. */

import { describe, expect, it } from 'vitest'
import { registerStatus as registered } from './command.js'
import { registerStatus } from './index.js'

describe('index.ts', () => {
  describe('registerStatus', () => {
    it('should expose the GitHub status registration', () => {
      expect(registerStatus).toBe(registered)
    })
  })
})
