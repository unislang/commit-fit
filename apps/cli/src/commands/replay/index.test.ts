/** @file Test the replay command entry point. */

import { describe, expect, it } from 'vitest'
import { registerReplay as registered } from './command.js'
import { registerReplay } from './index.js'

describe('index.ts', () => {
  describe('registerReplay', () => {
    it('should expose the replay registration', () => {
      expect(registerReplay).toBe(registered)
    })
  })
})
