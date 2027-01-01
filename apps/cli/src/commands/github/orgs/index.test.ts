/** @file Test the GitHub orgs subcommand entry point. */

import { describe, expect, it } from 'vitest'
import { registerOrgs as registered } from './command.js'
import { registerOrgs } from './index.js'

describe('index.ts', () => {
  describe('registerOrgs', () => {
    it('should expose the GitHub orgs registration', () => {
      expect(registerOrgs).toBe(registered)
    })
  })
})
