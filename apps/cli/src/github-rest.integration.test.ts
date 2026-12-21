/** @file Test REST throttling and sequential page retries. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { githubSchema, cacheSchema } from '@commit-fit/domain'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { githubRest } from './github-rest.js'

describe('github-rest.ts', () => {
  const config = githubSchema.parse({})

  const headers = {
    'x-ratelimit-remaining': '0',
    'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 30),
  }

  beforeEach(vi.clearAllMocks)

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  afterEach(vi.restoreAllMocks)

  describe('githubRest', () => {
    it('should publish primary and secondary cooldowns even when the next attempt is disallowed', async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-remote-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const policy = { ...config, maxRetryAfterSeconds: 0, apiIntervalMs: 0 }
      const http = vi
        .fn()
        .mockResolvedValueOnce(Response.json({}, { headers }))
        .mockResolvedValueOnce(
          Response.json(
            { message: 'slow down' },
            { status: 429, headers: { 'retry-after': '60' } },
          ),
        )
      vi.stubGlobal('fetch', http)
      const primary = cacheSchema.parse({ directory, quotaGroup: 'primary' })
      const secondary = cacheSchema.parse({
        directory,
        quotaGroup: 'secondary',
      })
      await githubRest(policy, 'one', undefined, primary).get('user')
      await expect(
        githubRest(policy, 'one', undefined, secondary).get('user'),
      ).rejects.toThrow('rate limit')
      for (const cache of [primary, secondary])
        await expect(
          githubRest(policy, 'other', undefined, cache).get('user'),
        ).rejects.toThrow('cooldown')
      expect(http).toHaveBeenCalledTimes(2)
      expect(http).toHaveBeenCalledWith(
        'https://api.github.com/user',
        expect.any(Object),
      )
    })
  })
})
