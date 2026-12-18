/** @file Test clone pacing, retries and cleanup. */

import { afterEach, expect, test, vi } from 'vitest'
import { existsSync, mkdirSync } from 'node:fs'
import { githubSchema, cacheSchema } from '@commit-fit/domain'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { cloneTransport } from './github-clone.js'
const invoke = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ spawnSync: invoke }))
const config = githubSchema.parse({
  auth: 'oauth',
  executable: 'my-gh',
  hostname: 'example.org',
})
const limited = {
  status: 1,
  stderr: 'fatal: private: The requested URL returned error: 429',
}
afterEach(() => {
  invoke.mockReset()
})
test('a throttled Git session protects the next transport using the same host and cache', async (t) => {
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
test('paces bare clones and retries a throttled transport without repeating review', async () => {
  const wait = vi.fn().mockResolvedValue(undefined)
  const clone = cloneTransport(config, wait)
  const paths: string[] = []
  invoke.mockImplementation((_git: string, args: string[]) => {
    const path = String(args.at(-1))
    paths.push(path)
    mkdirSync(path)
    return paths.length === 1 ? limited : { status: 0 }
  })
  const review = vi.fn((path: string) => Promise.resolve(existsSync(path)))
  for (const name of ['x/..', '--config=x', 'a/b/c', 'a/name?x=1'])
    await expect(clone('git', name, review)).rejects.toThrow()
  expect(await clone('git', 'lab/widget', review, 'trunk')).toBe(true)
  expect(review).toHaveBeenCalledTimes(1)
  expect(paths[0]).not.toBe(paths[1])
  expect(paths.some((path) => existsSync(path))).toBe(false)
  expect(invoke.mock.lastCall?.[1]).toEqual(
    expect.arrayContaining([
      'trunk',
      '--bare',
      'https://example.org/lab/widget.git',
    ]),
  )
  expect(invoke.mock.lastCall?.[2]).toMatchObject({
    env: { COMMIT_FIT_GH_EXECUTABLE: 'my-gh' },
  })
  expect(wait.mock.calls[0]?.[0]).toBeGreaterThan(59000)
  await expect(
    clone('git', 'lab/widget', () => Promise.reject(Error('model 429'))),
  ).rejects.toThrow('model 429')
  expect(invoke).toHaveBeenCalledTimes(3)
  expect(paths.some((path) => existsSync(path))).toBe(false)
  expect(wait).toHaveBeenCalledTimes(2)
})
test('fails closed on exhausted clone budgets and avoids retrying ordinary errors', async () => {
  const scan = vi.fn()
  invoke.mockReturnValueOnce({ status: 1 }).mockReturnValue(limited)
  for (const policy of [{ retries: 0 }, { maxRetryAfterSeconds: 1 }]) {
    const clone = cloneTransport({ ...config, ...policy, cloneIntervalMs: 0 })
    if ('retries' in policy)
      await expect(clone('git', 'a/b', scan)).rejects.toThrow('Cannot clone')
    await expect(clone('git', 'a/b', scan)).rejects.toThrow('rate limit')
    await expect(clone('git', 'a/c', scan)).rejects.toThrow('suspended')
  }
  expect(invoke).toHaveBeenCalledTimes(3)
  expect(scan).not.toHaveBeenCalled()
})
