/** @file Test the shared review evidence fixtures. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { finding, measured, reduction } from './review.fixtures.js'

describe('review.fixtures.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('reduction', () => {
    it('should describe a consistent fall in one function and its file', () => {
      expect(reduction.after - reduction.before).toBe(reduction.delta)
      expect(reduction.fileDelta).toBe(-12)
      expect([reduction.id, reduction.path, reduction.symbol]).toEqual([
        'abc',
        'src/app.ts',
        'run',
      ])
    })
  })

  describe('finding', () => {
    it('should describe an unmeasured finding on the same revision', () => {
      expect(finding.id).toBe(reduction.id)
      expect([finding.priority, finding.severity]).toEqual([
        'Elevated',
        'medium',
      ])
      expect(finding.occurrences).toBe(1)
      expect(Object.keys(finding)).not.toContain('before')
    })
  })

  describe('measured', () => {
    it('should describe a measured rise in the same file', () => {
      expect(measured.basis).toBe('measurement')
      expect(measured.path).toBe(reduction.path)
      expect(measured.after - measured.before).toBe(11)
    })
  })
})
