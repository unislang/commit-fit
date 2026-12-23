/** @file Test discovery configuration. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { discoverySchema } from './inventory.schema.js'

describe('inventory.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('discoverySchema.parse', () => {
    it('should validate ecosystem discovery settings', () => {
      const config = discoverySchema.parse({
        languages: { Custom: ['*.xt'] },
        managers: [],
      })
      expect(config.languages).toEqual({ Custom: ['*.xt'] })
      expect(config.managers).toEqual([])
      expect(config.manifests.JVM).toContain('pom.xml')
    })
  })
})
