/** @file Test the GitHub command group entry point. */

import { describe, expect, it } from 'vitest'
import { registerGithub as registered } from './command.js'
import { registerGithub } from './index.js'

describe('index.ts', () => {
  describe('registerGithub', () => {
    it('should expose the GitHub group registration', () => {
      expect(registerGithub).toBe(registered)
    })
  })
})
