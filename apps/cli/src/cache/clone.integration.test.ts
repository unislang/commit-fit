/** @file Exercise managed Git fetch against a real local remote and reject unsafe lease targets. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  rmSync,
  readdirSync,
  writeFileSync,
  renameSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { cacheSchema, githubSchema } from '@commit-fit/domain'
import { cloneTransport } from '../github-clone.js'
import { managedClone, refreshArgs } from './clone.js'
import { cacheRoot } from './database.js'

describe('clone.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('cloneTransport', () => {
    it('should fetch current remote objects into one scoped bare repository, including rewritten history', async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-fetch-'))
      t.onTestFinished(() => {
        vi.unstubAllEnvs()
        rmSync(directory, { recursive: true, force: true, maxRetries: 3 })
      })
      const cache = cacheSchema.parse({ directory, clones: true })
      const remote = join(directory, 'origin')
      /**
       * Run a fixture Git command at a specified repository.
       * @param path - Worktree or managed bare repository.
       * @param args - Git command arguments.
       * @returns Trimmed command output.
       * @throws If the Git command fails.
       */
      function git(path: string, ...args: string[]) {
        return execFileSync(
          'git',
          [
            '-C',
            path,
            '-c',
            'user.name=fixture',
            '-c',
            'user.email=a@example.org',
            '-c',
            'commit.gpgsign=false',
            ...args,
          ],
          { encoding: 'utf8' },
        ).trim()
      }
      git(directory, 'init', '--quiet', '-b', 'trunk', 'origin')
      git(remote, 'commit', '--allow-empty', '-qm', 'first')
      const original = git(remote, 'rev-parse', 'HEAD')
      git(remote, 'tag', '--no-sign', 'v1')
      vi.stubEnv('GIT_CONFIG_COUNT', '1')
      vi.stubEnv(
        'GIT_CONFIG_KEY_0',
        'url.' + pathToFileURL(remote).href + '.insteadOf',
      )
      vi.stubEnv('GIT_CONFIG_VALUE_0', 'https://github.invalid/lab/demo.git')
      const acquire = cloneTransport(
        githubSchema.parse({
          hostname: 'github.invalid',
          auth: 'oauth',
          cloneIntervalMs: 0,
        }),
        undefined,
        cache,
      )
      const inspect = vi.fn((path: string) =>
        Promise.resolve({
          path,
          head: git(path, 'rev-parse', 'HEAD'),
          tags: git(path, 'tag'),
        }),
      )
      await expect(acquire('git', 'lab/demo', inspect)).rejects.toThrow(
        'identity',
      )
      const first = await acquire(
        'git',
        'lab/demo',
        inspect,
        undefined,
        'alice',
      )
      expect(first).toMatchObject({ head: original, tags: 'v1' })
      git(remote, 'tag', '-d', 'v1')
      git(remote, 'commit', '--amend', '--allow-empty', '-qm', 'replacement')
      const second = await acquire(
        'git',
        'lab/demo',
        inspect,
        undefined,
        'alice',
      )
      expect(second.path).toBe(first.path)
      expect(second.head).not.toBe(first.head)
      expect(second.tags).toBe('')
      const other = await acquire('git', 'lab/demo', inspect, 'trunk', 'bob')
      expect(other.path).not.toBe(first.path)
      expect(other.head).toBe(second.head)
      renameSync(remote, join(directory, 'unavailable'))
      await expect(
        acquire('git', 'lab/demo', inspect, undefined, 'alice'),
      ).rejects.toThrow('Cannot clone')
      expect(inspect).toHaveBeenCalledTimes(3)
    })
  })

  describe('managedClone', () => {
    it('should reject invalid refspecs, unavailable Git and unexpected cache files', async (t) => {
      const directory = mkdtempSync(join(tmpdir(), 'cf-managed-'))
      t.onTestFinished(() => {
        rmSync(directory, { recursive: true, force: true })
      })
      const cache = cacheSchema.parse({ directory, clones: true })
      expect(() => refreshArgs('path', 'url', 'branch:other')).toThrow(
        'Invalid',
      )
      const visit = vi.fn()
      await expect(
        managedClone(cache, 'nonexistent-executable', ['x'], visit),
      ).rejects.toThrow('initialize')
      const root = cacheRoot(cache)
      const name = String(readdirSync(root).find((f) => f.endsWith('.sqlite')))
      writeFileSync(join(root, name.replace('.sqlite', '.git')), 'occupied')
      await expect(managedClone(cache, 'git', ['x'], visit)).rejects.toThrow(
        'Unsafe',
      )
      expect(visit).toHaveBeenCalledTimes(0)
    })
  })
})
