/** @file Test REST throttling and sequential page retries. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { githubSchema } from '@commit-fit/domain'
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
    it('should wait after the last successful request and retries only the limited page with a new timeout', async () => {
      const wait = vi.fn().mockResolvedValue(undefined)
      const next = { link: '<https://untrusted.test>; rel="next"' }
      const http = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json([1], { headers: { ...next, ...headers } }),
        )
        .mockResolvedValueOnce(
          Response.json(
            { message: 'primary rate limit' },
            { status: 403, headers },
          ),
        )
        .mockResolvedValueOnce(
          Response.json(
            { message: 'slow down' },
            { status: 429, headers: { 'retry-after': '3' } },
          ),
        )
        .mockResolvedValueOnce(Response.json([2]))
      vi.stubGlobal('fetch', http)
      const rest = githubRest(config, 'demo', wait)
      expect(await rest.pages('user/repos')).toEqual([1, 2])
      expect(wait).toHaveBeenCalledTimes(3)
      expect(wait.mock.calls[0]?.[0]).toBeGreaterThan(20000)
      expect(wait.mock.calls[1]?.[0]).toBeGreaterThan(20000)
      expect(wait).toHaveBeenLastCalledWith(3000)
      expect(http.mock.calls.slice(1).map(([url]) => String(url))).toEqual(
        Array(3).fill('https://api.github.com/user/repos?per_page=100&page=2'),
      )
      http.mockResolvedValueOnce(Response.json([], { headers: next }))
      await expect(rest.pages('user/repos')).rejects.toThrow('Incomplete')
    })
    it('should honor headerless rate limits and suppresses later requests once the budget is spent', async () => {
      const wait = vi.fn().mockResolvedValue(undefined)
      const http = vi
        .fn()
        .mockImplementation(() =>
          Promise.resolve(
            Response.json({ message: 'slow down' }, { status: 429 }),
          ),
        )
      vi.stubGlobal('fetch', http)
      const rest = githubRest(config, 'demo', wait)
      await expect(rest.get('user')).rejects.toThrow('rate limit')
      expect(wait).toHaveBeenCalledExactlyOnceWith(60000)
      await expect(rest.get('repos/a/b')).rejects.toThrow('suspended')
      expect(http).toHaveBeenCalledTimes(2)
      expect(http).toHaveBeenLastCalledWith(
        'https://api.github.com/user',
        expect.any(Object),
      )
      http.mockResolvedValueOnce(
        Response.json(
          { message: 'rate limit exceeded' },
          { status: 403, headers: { 'x-ratelimit-remaining': '0' } },
        ),
      )
      await expect(
        githubRest({ ...config, retries: 0 }, 'demo', wait).get('user'),
      ).rejects.toThrow('rate limit')
      expect(wait).toHaveBeenCalledExactlyOnceWith(60000)
    })
  })
})
