/** @file Test dependency inventory schemas. */

import { describe, it, expect } from 'vitest'
import { sbomSchema } from './sbom.js'

describe('sbom.ts', () => {
  describe('sbomSchema.safeParse', () => {
    it('should reject malformed dependency snapshots', () => {
      expect(sbomSchema.safeParse({ packages: [{}] }).success).toBe(false)
    })
  })
})
