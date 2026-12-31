/** @file Test REST cooldowns shared through the persistent cache. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { githubSchema, cacheSchema } from '@commit-fit/domain'
import { exhausted } from './github.fixtures.js'
import { githubRest } from './github-rest.js'
import { scratch } from './workspace.fixtures.js'

describe('github-rest.ts', () => {
  const policy = githubSchema.parse({
    maxRetryAfterSeconds: 0,
    apiIntervalMs: 0,
  })

  beforeEach(vi.clearAllMocks)

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('githubRest', () => {
    it('should publish primary and secondary cooldowns even when the next attempt is disallowed', async (t) => {
      const directory = scratch(t, 'cf-remote-')
      const headers = exhausted(Date.now())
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
