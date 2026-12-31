/** @file Compare cached and fresh reports across interrupted, extended and replaced Git histories. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { cacheSchema, defaults } from '@commit-fit/domain'
import { ok as assertFixture } from 'node:assert/strict'

describe('scan-history.ts', async () => {
  const generate = vi.fn()

  vi.doMock('@commit-fit/ai', () => ({ reviewer: vi.fn(() => generate) }))

  const { scanHistory } = await import('./scan-history.js')

  afterAll(() => {
    vi.doUnmock('@commit-fit/ai')
    vi.resetModules()
  })

  /**
   * Require the first item of a list.
   * @param items - List expected to hold at least one item.
   * @returns The first item.
   * @throws If the list is empty.
   */
  function first<T>(items: readonly T[]) {
    const [item] = items
    assertFixture(item !== undefined)
    return item
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('scanHistory', () => {
    it('should resume completed work and rebuild only reachable aggregate evidence', async (t) => {
      const cwd = mkdtempSync(join(tmpdir(), 'cf-resume-'))
      t.onTestFinished(() => {
        rmSync(cwd, { recursive: true, force: true })
      })
      const cache = cacheSchema.parse({
        directory: join(cwd, 'cache'),
        reviews: true,
      })
      const settings = { ...defaults, cache }
      /**
       * Run Git in the test worktree.
       * @param args - Git arguments.
       * @returns Trimmed command output.
       * @throws For fixture Git failures.
       */
      const git = (...args: string[]) =>
        execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
      git('init', '-q', '-b', 'main')
      git('config', 'user.email', 'a@example.com')
      git('config', 'user.name', 'A')
      git('config', 'commit.gpgsign', 'false')
      writeFileSync(
        join(cwd, 'package.json'),
        '{"dependencies":{"fixture":"1"}}',
      )
      git('add', 'package.json')
      git('commit', '-qm', 'Add manifest')
      const base = git('rev-parse', 'HEAD')
      writeFileSync(join(cwd, 'a.ts'), 'function test(){ return true }')
      git('add', 'a.ts')
      git('commit', '-qm', 'Adjust feature', '-m', 'Fixes: ' + base)
      const options = { provider: 'ollama', model: 'local', settings }
      const review = {
        type: 'fix',
        description: 'update parser',
        summary: 'fixture',
        feature: 'parser',
        findings: [],
      }
      generate
        .mockResolvedValueOnce(review)
        .mockRejectedValueOnce(Error('interrupted'))
        .mockResolvedValue(review)
      await expect(scanHistory(cwd, options, vi.fn())).rejects.toThrow(
        'interrupted',
      )
      const resumed = await scanHistory(cwd, options, vi.fn())
      expect(resumed.reuse).toEqual({
        commits: 1,
        reviews: 0,
        analyzed: 1,
        requests: 1,
      })
      expect(
        resumed.commits.map((commit) => commit.baseline !== undefined),
      ).toEqual([true, false])
      expect(first(resumed.profiles).signals).toHaveLength(1)
      expect(generate).toHaveBeenCalledTimes(3)
      git('tag', '--no-sign', 'release')
      const repeat = await scanHistory(cwd, options, vi.fn())
      expect(repeat.reuse).toMatchObject({ commits: 2, requests: 0 })
      expect(repeat.commits).toEqual(resumed.commits)
      expect(repeat.projects).toEqual(resumed.projects)
      expect(repeat.revisions).toMatchObject([{ name: 'release' }])
      const updated = await scanHistory(
        cwd,
        {
          ...options,
          settings: {
            ...settings,
            analysis: { ...settings.analysis, largePatch: 1 },
          },
        },
        vi.fn(),
      )
      expect(updated.reuse).toEqual({
        commits: 0,
        reviews: 2,
        analyzed: 2,
        requests: 0,
      })
      expect(generate).toHaveBeenCalledTimes(3)
      git('switch', '--quiet', '-c', 'replacement', base)
      writeFileSync(join(cwd, 'other.ts'), 'function other() {}')
      git('add', 'other.ts')
      git('commit', '-qm', 'Different change')
      const rewritten = await scanHistory(cwd, options, vi.fn())
      expect(rewritten.reuse).toMatchObject({
        commits: 1,
        analyzed: 1,
        requests: 1,
      })
      expect(first(rewritten.profiles).signals).toHaveLength(0)
      expect(rewritten.revisions).toHaveLength(0)
      const fresh = await scanHistory(
        cwd,
        { provider: 'ollama', model: 'local' },
        vi.fn(),
      )
      expect(rewritten.commits).toEqual(fresh.commits)
      expect(rewritten.projects).toEqual(fresh.projects)
      const offline = { provider: 'offline', settings, identity: 'local-test' }
      const strict = await scanHistory(
        cwd,
        {
          ...offline,
          settings: {
            ...settings,
            analysis: { ...settings.analysis, rootPolicy: 'review' },
          },
        },
        vi.fn(),
      )
      expect(first(strict.commits).baseline).toBeUndefined()
      const limited = await scanHistory(cwd, { ...offline, limit: 1 }, vi.fn())
      expect(limited.reuse).toMatchObject({ analyzed: 1, commits: 0 })
      const full = await scanHistory(cwd, offline, vi.fn())
      expect(full.reuse).toMatchObject({ analyzed: 2, commits: 0 })
      git('commit', '--allow-empty', '-qm', 'third')
      const window = { ...offline, limit: 3 }
      expect((await scanHistory(cwd, window, vi.fn())).reuse).toMatchObject({
        commits: 2,
        analyzed: 1,
      })
      git('commit', '--allow-empty', '-qm', 'fourth')
      const shifted = await scanHistory(cwd, window, vi.fn())
      expect(shifted.reuse).toMatchObject({ commits: 1, analyzed: 2 })
      expect(shifted.commits).toEqual(
        (await scanHistory(cwd, { provider: 'offline', limit: 3 }, vi.fn()))
          .commits,
      )
      writeFileSync(
        join(cwd, '.mailmap'),
        'Canonical <new@example.org> A <a@example.com>\n',
      )
      git('add', '.mailmap')
      git('commit', '-qm', 'Resolve canonical author')
      const mapped = await scanHistory(cwd, offline, vi.fn())
      const uncached = await scanHistory(cwd, { provider: 'offline' }, vi.fn())
      expect(mapped.reuse?.commits).toBeGreaterThan(0)
      expect(mapped.profiles).toEqual(uncached.profiles)
      expect(mapped.commits).toEqual(uncached.commits)
      expect(mapped.profiles).toMatchObject([{ author: 'new@example.org' }])
      git(
        'clone',
        '--bare',
        '--quiet',
        '--depth',
        '1',
        pathToFileURL(cwd).href,
        'shallow.git',
      )
      const shallow = await scanHistory(
        join(cwd, 'shallow.git'),
        offline,
        vi.fn(),
      )
      expect(first(shallow.commits).baseline).toBeUndefined()
      expect(shallow.reuse).toMatchObject({ commits: 0, analyzed: 1 })
      expect(shallow.activity).toMatchObject({ limited: true })
      expect(shallow.commits[0]).toMatchObject({
        diffUnavailable: 'shallow',
        parents: [git('rev-parse', 'HEAD~')],
        files: [],
        findings: [],
        added: 0,
        deleted: 0,
      })
      const partial = await scanHistory(
        join(cwd, 'shallow.git'),
        {
          ...options,
          settings: {
            ...settings,
            analysis: { ...settings.analysis, largePatch: 1 },
          },
        },
        vi.fn(),
      )
      expect(partial.reuse).toMatchObject({ requests: 0 })
      git('-C', 'shallow.git', 'fetch', '--unshallow', 'origin')
      const deep = await scanHistory(
        join(cwd, 'shallow.git'),
        { provider: 'offline' },
        vi.fn(),
      )
      expect(deep.activity).toMatchObject({ limited: false })
      const latest = first(deep.commits.slice(-1))
      expect(latest).toMatchObject({ added: 1 })
      expect(latest.diffUnavailable).toBeUndefined()
      const bare = join(cwd, 'shallow.git')
      const bareOptions = { ...offline, identity: 'bare-test' }
      await scanHistory(bare, bareOptions, vi.fn())
      const cachedBare = await scanHistory(bare, bareOptions, vi.fn())
      expect(cachedBare.profiles).toEqual(deep.profiles)
      expect(cachedBare.commits).toEqual(deep.commits)
      const disabled = await scanHistory(
        cwd,
        {
          provider: 'offline',
          settings: {
            ...settings,
            cache: { ...cache, analysis: false, reviews: false },
          },
        },
        vi.fn(),
      )
      expect(disabled.reuse).toBeUndefined()
    }, 90000)
  })
})
