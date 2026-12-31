/** @file Test the temporary directory fixture. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { scratch } from './workspace.fixtures.js'

describe('workspace.fixtures.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('scratch', () => {
    it('should create a prefixed directory and remove it with the scheduled cleanup', () => {
      const cleanups: (() => void)[] = []
      const onTestFinished = vi.fn((cleanup: () => void) => {
        cleanups.push(cleanup)
      })
      const directory = scratch({ onTestFinished }, 'cf-scratch-')
      expect(directory.startsWith(tmpdir())).toBe(true)
      expect(directory).toContain('cf-scratch-')
      expect(existsSync(directory)).toBe(true)
      expect(onTestFinished).toHaveBeenCalledExactlyOnceWith(
        expect.any(Function),
      )
      expect(cleanups).toHaveLength(1)
      cleanups.forEach((cleanup) => {
        cleanup()
      })
      expect(existsSync(directory)).toBe(false)
    })
  })
})
