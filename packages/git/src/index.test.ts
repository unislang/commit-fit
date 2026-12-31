/** @file Test Git package exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { planRewrite, repository, validateTitle } from './index.js'
import { repository as localRepository } from './repository.js'
import * as rewrite from './rewrite.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('repository', () => {
    it('should expose local repository access', () => {
      expect(repository).toBe(localRepository)
    })
  })

  describe('planRewrite', () => {
    it('should expose title rewrite planning', () => {
      expect(planRewrite).toBe(rewrite.planRewrite)
    })
  })

  describe('validateTitle', () => {
    it('should expose title validation', () => {
      expect(validateTitle).toBe(rewrite.validateTitle)
    })
  })
})
