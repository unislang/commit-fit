/** @file Test Git package exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { planRewrite, repository, validateTitle } from './index.js'
import { repository as localRepository } from './repository.js'
import * as rewrite from './rewrite.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('git exports', () => {
    it('should expose repository access and title rewrite planning', () => {
      expect(repository).toBe(localRepository)
      expect({ planRewrite, validateTitle }).toEqual({
        planRewrite: rewrite.planRewrite,
        validateTitle: rewrite.validateTitle,
      })
    })
  })
})
