/** @file Test REST throttling and sequential page retries. */

import { afterEach, expect, test, vi } from 'vitest'
import { githubSchema, cacheSchema } from '@commit-fit/domain'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { githubRest } from './github-rest.js'
const config = githubSchema.parse({})
test('publishes primary and secondary cooldowns even when the next attempt is disallowed', async (t) => {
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
  for (const quotaGroup of ['primary', 'secondary']) {
    const cache = cacheSchema.parse({ directory, quotaGroup })
    const client = githubRest(policy, 'one', undefined, cache)
    if (quotaGroup === 'primary') await client.get('user')
    else await expect(client.get('user')).rejects.toThrow('rate limit')
    await expect(
      githubRest(policy, 'other', undefined, cache).get('user'),
    ).rejects.toThrow('cooldown')
  }
  expect(http).toHaveBeenCalledTimes(2)
})
afterEach(() => {
  vi.unstubAllGlobals()
})
const headers = {
  'x-ratelimit-remaining': '0',
  'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 30),
}
test('waits after the last successful request and retries only the limited page with a new timeout', async () => {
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
test('honors headerless rate limits and suppresses later requests once the budget is spent', async () => {
  const wait = vi.fn().mockResolvedValue(undefined)
  const http = vi
    .fn()
    .mockImplementation(() =>
      Promise.resolve(Response.json({ message: 'slow down' }, { status: 429 })),
    )
  vi.stubGlobal('fetch', http)
  const rest = githubRest(config, 'demo', wait)
  await expect(rest.get('user')).rejects.toThrow('rate limit')
  expect(wait).toHaveBeenCalledExactlyOnceWith(60000)
  await expect(rest.get('repos/a/b')).rejects.toThrow('suspended')
  expect(http).toHaveBeenCalledTimes(2)
  http.mockResolvedValueOnce(
    Response.json(
      { message: 'rate limit exceeded' },
      { status: 403, headers: { 'x-ratelimit-remaining': '0' } },
    ),
  )
  await expect(
    githubRest({ ...config, retries: 0 }, 'demo', wait).get('user'),
  ).rejects.toThrow('rate limit')
  expect(wait).toHaveBeenCalledTimes(1)
})
