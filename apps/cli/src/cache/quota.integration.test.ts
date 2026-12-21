/** @file Validate shared budget admission, isolation and real CLI process coordination. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { cacheSchema } from '@commit-fit/domain'
import { quota } from './quota.js'

describe('quota.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('quota', () => {
    it('should recheck the deadline after sleeping and isolates hosts, groups and transports', async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-wait-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const config = cacheSchema.parse({ directory })
      const a = quota(config, 'host', 'rest')
      const b = quota(config, 'host', 'rest')
      let now = 1000
      vi.spyOn(Date, 'now').mockImplementation(() => now)
      const wait = vi.fn(async (ms: number) => {
        now += ms
        if (now === 1100) await b.defer(300)
      })
      await a.enter(100, 1000, wait)
      await b.enter(100, 1000, wait)
      expect(wait.mock.calls).toEqual([[100], [300]])
      await a.defer(500)
      await b.defer(200)
      await expect(b.enter(1, 499, wait)).rejects.toThrow('cooldown')
      await quota(config, 'other', 'rest').enter(1000, 0, wait)
      await quota(config, 'host', 'git').enter(1000, 0, wait)
      await quota({ ...config, quotaGroup: 'private' }, 'host', 'rest').enter(
        1000,
        0,
        wait,
      )
      expect(wait).toHaveBeenCalledTimes(2)
    })
    it('should honor cooldowns across CLI processes', async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-multi-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const cache = cacheSchema.parse({ directory })
      const hostname = 'github.invalid'
      await quota(cache, hostname, 'rest').defer(60000)
      writeFileSync(
        join(directory, 'config.json'),
        JSON.stringify({
          cache,
          github: {
            hostname,
            auth: 'token',
            tokenEnv: 'MOCK_GH',
            maxRetryAfterSeconds: 0,
            retries: 0,
          },
        }),
      )
      const result = spawnSync(
        process.execPath,
        [
          resolve('apps/cli/dist/index.js'),
          '--config',
          'config.json',
          'github',
          'status',
        ],
        {
          cwd: directory,
          encoding: 'utf8',
          env: { ...process.env, MOCK_GH: 'simulated-token' },
          timeout: 10000,
        },
      )
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('Shared GitHub rest cooldown')
      expect(result.stderr).not.toContain('simulated-token')
    })
  })
})
