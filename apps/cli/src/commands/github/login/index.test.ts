/** @file Test the GitHub login subcommand entry point. */

import { describe, expect, it } from 'vitest'
import { registerLogin as registered } from './command.js'
import { registerLogin } from './index.js'

describe('index.ts', () => {
  describe('registerLogin', () => {
    it('should expose the GitHub login registration', () => {
      expect(registerLogin).toBe(registered)
    })
  })
})
