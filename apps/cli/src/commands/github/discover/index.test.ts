/** @file Test the GitHub discover subcommand entry point. */

import { describe, expect, it } from 'vitest'
import { registerDiscover as registered } from './command.js'
import { registerDiscover } from './index.js'

describe('index.ts', () => {
  describe('registerDiscover', () => {
    it('should expose the GitHub discover registration', () => {
      expect(registerDiscover).toBe(registered)
    })
  })
})
