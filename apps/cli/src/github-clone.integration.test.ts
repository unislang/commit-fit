/** @file Test clone pacing, retries and cleanup. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { githubSchema, cacheSchema } from '@commit-fit/domain'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

describe('github-clone.ts', async () => {
  const invoke = vi.fn()

  vi.doMock('node:child_process', () => ({ spawnSync: invoke }))

  const { cloneTransport } = await import('./github-clone.js')

  afterAll(() => {
    vi.doUnmock('node:child_process')
    vi.resetModules()
  })

  const config = githubSchema.parse({
    auth: 'oauth',
    executable: 'my-gh',
    hostname: 'example.org',
  })

  const limited = {
    status: 1,
    stderr: 'fatal: private: The requested URL returned error: 429',
  }

  beforeEach(vi.clearAllMocks)

  afterEach(() => {
    invoke.mockReset()
  })

  afterEach(vi.restoreAllMocks)

  describe('cloneTransport', () => {
    it('should share a throttle deadline across transports for one host', async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-git-limit-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const cache = cacheSchema.parse({ directory })
      const policy = {
        ...config,
        retries: 0,
        maxRetryAfterSeconds: 0,
        cloneIntervalMs: 0,
      }
      invoke.mockReturnValue(limited)
      await expect(
        cloneTransport(policy, undefined, cache)('git', 'a/b', vi.fn()),
      ).rejects.toThrow('rate limit')
      await expect(
        cloneTransport(policy, undefined, cache)('git', 'c/d', vi.fn()),
      ).rejects.toThrow('cooldown')
      expect(invoke).toHaveBeenCalledTimes(1)
    })
  })
})
