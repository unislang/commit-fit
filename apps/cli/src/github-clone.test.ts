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
import { existsSync, mkdirSync } from 'node:fs'
import { githubSchema } from '@commit-fit/domain'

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
    it('should pace bare clones and retry a throttled transport without repeating review', async () => {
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
      expect(review).toHaveBeenCalledExactlyOnceWith(paths[1])
      expect(paths[0]).not.toBe(paths[1])
      expect(paths.some((path) => existsSync(path))).toBe(false)
      expect(invoke).toHaveBeenLastCalledWith(
        'git',
        expect.arrayContaining([
          'trunk',
          '--bare',
          'https://example.org/lab/widget.git',
        ]),
        expect.any(Object),
      )
      expect(invoke.mock.lastCall?.[2]).toMatchObject({
        env: { COMMIT_FIT_GH_EXECUTABLE: 'my-gh' },
      })
      expect(wait.mock.calls.flat()[0]).toBeGreaterThan(59000)
      await expect(
        clone('git', 'lab/widget', () => Promise.reject(Error('model 429'))),
      ).rejects.toThrow('model 429')
      expect(invoke).toHaveBeenCalledTimes(3)
      expect(paths.some((path) => existsSync(path))).toBe(false)
      expect(wait).toHaveBeenCalledTimes(2)
    })
    it('should fail closed on exhausted clone budgets and avoid retrying ordinary errors', async () => {
      const scan = vi.fn()
      invoke.mockReturnValueOnce({ status: 1 }).mockReturnValue(limited)
      const initial = cloneTransport({
        ...config,
        retries: 0,
        cloneIntervalMs: 0,
      })
      await expect(initial('git', 'a/b', scan)).rejects.toThrow('Cannot clone')
      for (const policy of [{ retries: 0 }, { maxRetryAfterSeconds: 1 }]) {
        const clone = cloneTransport({
          ...config,
          ...policy,
          cloneIntervalMs: 0,
        })
        await expect(clone('git', 'a/b', scan)).rejects.toThrow('rate limit')
        await expect(clone('git', 'a/c', scan)).rejects.toThrow('suspended')
      }
      expect(invoke).toHaveBeenCalledTimes(3)
      expect(invoke).toHaveBeenLastCalledWith(
        'git',
        expect.arrayContaining(['--bare', 'https://example.org/a/b.git']),
        expect.any(Object),
      )
      expect(scan).toHaveBeenCalledTimes(0)
    })
  })
})
