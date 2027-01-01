/** @file Test the GitHub scan subcommand entry point. */

import { describe, expect, it } from 'vitest'
import { registerGithubScan as registered } from './command.js'
import { registerGithubScan } from './index.js'

describe('index.ts', () => {
  describe('registerGithubScan', () => {
    it('should expose the GitHub scan registration', () => {
      expect(registerGithubScan).toBe(registered)
    })
  })
})
