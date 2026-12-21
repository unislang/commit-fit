/** @file Test dependency inventory schemas. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { sbomSchema } from './sbom.js'

describe('sbom.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('sbomSchema.safeParse', () => {
    it('should reject malformed dependency snapshots', () => {
      expect(sbomSchema.safeParse({ packages: [{}] }).success).toBe(false)
    })
  })
})
