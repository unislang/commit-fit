/** @file Test clone throttling shared through the persistent cache. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { cacheSchema } from '@commit-fit/domain'
import {
  enterprise,
  mockedTransport,
  restoreTransport,
  throttled,
} from './github.fixtures.js'
import { scratch } from './workspace.fixtures.js'

describe('github-clone.ts', async () => {
  const invoke = vi.fn()
  const cloneTransport = await mockedTransport(invoke)

  beforeEach(() => {
    vi.clearAllMocks()
    invoke.mockReturnValue(throttled)
  })

  afterEach(() => {
    invoke.mockReset()
    vi.restoreAllMocks()
  })

  afterAll(restoreTransport)

  describe('cloneTransport', () => {
    it('should share a throttle deadline across transports for one host', async (t) => {
      const cache = cacheSchema.parse({
        directory: scratch(t, 'cf-git-limit-'),
      })
      const policy = {
        ...enterprise,
        retries: 0,
        maxRetryAfterSeconds: 0,
        cloneIntervalMs: 0,
      }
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
