/** @file Test the GitHub repos subcommand entry point. */

import { describe, expect, it } from 'vitest'
import { registerRepos as registered } from './command.js'
import { registerRepos } from './index.js'

describe('index.ts', () => {
  describe('registerRepos', () => {
    it('should expose the GitHub repos registration', () => {
      expect(registerRepos).toBe(registered)
    })
  })
})
