/** @file Test the GitHub throttling inputs and the mocked clone transport. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import {
  enterprise,
  exhausted,
  mockedTransport,
  restoreTransport,
  throttled,
} from './github.fixtures.js'

describe('github.fixtures.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(() => {
    restoreTransport()
    vi.restoreAllMocks()
  })

  describe('enterprise', () => {
    it('should describe a custom host with default pacing', () => {
      expect(enterprise).toMatchObject({
        auth: 'oauth',
        executable: 'my-gh',
        hostname: 'example.org',
        retries: 2,
      })
    })
  })

  describe('throttled', () => {
    it('should report a failed transport with a rate limit status', () => {
      expect(throttled.status).toBe(1)
      expect(throttled.stderr).toContain('429')
    })
  })

  describe('exhausted', () => {
    it.each([
      [0, '30'],
      [1500, '32'],
    ] as const)('should reset %i ms thirty seconds later', (now, reset) => {
      expect(exhausted(now)).toEqual({
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': reset,
      })
    })
  })

  describe('mockedTransport', () => {
    it('should route Git through the stand-in launcher', async () => {
      const spawnSync = vi.fn(() => ({ status: 1 }))
      const clone = (await mockedTransport(spawnSync))({
        ...enterprise,
        retries: 0,
        cloneIntervalMs: 0,
      })
      await expect(clone('git', 'a/b', vi.fn())).rejects.toThrow('Cannot clone')
      expect(spawnSync).toHaveBeenCalledExactlyOnceWith(
        'git',
        expect.arrayContaining(['https://example.org/a/b.git']),
        expect.any(Object),
      )
    })
  })

  describe('restoreTransport', () => {
    it('should load the transport without the stand-in afterwards', async () => {
      const spawnSync = vi.fn()
      const mocked = await mockedTransport(spawnSync)
      restoreTransport()
      const { cloneTransport } = await import('./github-clone.js')
      const launcher = await import('node:child_process')
      expect(cloneTransport).not.toBe(mocked)
      expect(launcher.spawnSync).not.toBe(spawnSync)
      expect(spawnSync).toHaveBeenCalledTimes(0)
    })
  })
})
