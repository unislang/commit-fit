/** @file Test the query command entry point. */

import { describe, expect, it } from 'vitest'
import { registerQuery as registered } from './command.js'
import { registerQuery } from './index.js'

describe('index.ts', () => {
  describe('registerQuery', () => {
    it('should expose the query registration', () => {
      expect(registerQuery).toBe(registered)
    })
  })
})
