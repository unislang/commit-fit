/** @file Check identity stability, namespace separation and malformed key handling. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { fingerprint } from './fingerprint.js'

describe('fingerprint.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('fingerprint', () => {
    it('should preserve the existing checkpoint key format and separates ordered fields', () => {
      expect(fingerprint('a')).toBe('ac8d8342bbb2362d13f0a559a3621bb4')
      expect(fingerprint(['a', 'bc'])).not.toBe(fingerprint(['ab', 'c']))
      expect(() => fingerprint(1n)).toThrow()
    })
  })
})
