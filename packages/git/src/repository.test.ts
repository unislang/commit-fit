/** @file Test real Git history, bounded blob reads and branch creation. */

import { test, expect } from 'vitest'
import { repository } from './repository.js'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { analyze, compile } from '@commit-fit/analysis'
test('validates a real repository and rejects stale plans and existing branches', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'cf-git-'))
  t.onTestFinished(() => {
    rmSync(cwd, { recursive: true, force: true })
  })
  /**
   * Run Git against the temporary history.
   * @param args - Git arguments.
   * @returns Trimmed output.
   * @throws When Git exits unsuccessfully.
   */
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  expect(() => repository(join(cwd, 'missing'))).toThrow()
  expect(() => repository(cwd)).toThrow()
  git('init', '-qb', 'main')
  git('config', 'user.name', 'User')
  git('config', 'user.email', 'user@example.com')
  git('config', 'commit.gpgsign', 'false')
  writeFileSync(join(cwd, 'file'), Buffer.from([0, 1, 2]))
  git('add', 'file')
  git('commit', '--date=2001-01-01T12:00:00Z', '-qm', 'add binary')
  const repo = repository(cwd)
  const { head } = repo
  expect(repo.resolveCommit(head.slice(0, 9))).toBe(head)
  expect(() => repo.resolveCommit('--help')).toThrow('Expected a Git commit ID')
  expect(() => repo.resolveCommit('deadbeefdeadbeef')).toThrow()
  expect(repo.shallow()).toBe(false)
  expect(repo.sources(repo.inspect(head), []).size).toBe(0)
  expect(() => repo.sources(repo.inspect(head), ['foo\nbar'])).toThrow(
    'batch path',
  )
  expect(repo.tags()).toEqual([])
  expect(repo.tree(head)).toEqual([{ path: 'file', bytes: 3 }])
  git('tag', '--no-sign', 'v1')
  git('tag', '--no-sign', '-a', 'v2', '-m', 'release')
  expect(repo.tags()).toEqual([
    { name: 'v1', commit: head },
    { name: 'v2', commit: head },
  ])
  expect(repo.history(1)).toEqual([head])
  const report = {
    head,
    repo: cwd,
    provider: 'offline',
    generated: 'today',
    ...compile([analyze(repo.inspect(head))]),
  }
  expect(report.commits[0]?.files[0]?.binary).toBe(true)
  expect(report.commits[0]?.committedAt).toBe(
    git('show', '-s', '--format=%cI', head),
  )
  expect(report.commits[0]?.date).toContain('2001-01-01')
  expect(() => repo.rewrite({ ...report, head: '' })).toThrow(/full scan/)
  expect(() => repo.rewrite(report, '-bad')).toThrow(/Invalid branch/)
  const preview = repo.rewrite(report)
  expect(repo.rewrite(report, 'new')).toEqual(preview)
  expect(() => repo.rewrite(report, 'new')).toThrow()
  expect(git('rev-parse', 'HEAD')).toBe(head)
  const file = 'my file.ts'
  const source = 'function run(){return "é"}'
  writeFileSync(join(cwd, file), source)
  git('add', file)
  git('commit', '-qm', 'Add logic')
  const added = git('rev-parse', 'HEAD')
  expect(repo.sources(repo.inspect(added), [file]).get(file)).toEqual({
    before: '',
    after: source,
  })
  const patch = repo.inspect(added, false)
  expect(patch.diff).toBe('')
  const skipped = vi.fn()
  await repo.streamDiff({ ...patch, diffUnavailable: 'shallow' }, skipped)
  expect(skipped).not.toHaveBeenCalled()
  const lines: string[] = []
  await repo.streamDiff(patch, (line) => {
    lines.push(line)
  })
  expect(lines.join('\n') + '\n').toBe(repo.inspect(added).diff)
  await expect(
    repo.streamDiff({ ...patch, id: 'bad-revision' }, () => undefined),
  ).rejects.toThrow()
  await expect(
    repo.streamDiff(patch, () => {
      throw Error('parser')
    }),
  ).rejects.toThrow('parser')
  expect(repo.sources(patch, [file], 2).size).toBe(0)
  expect(repo.sources(patch, [file, 'file'], 4).size).toBe(1)
  const small = repository(cwd, { ...defaults.git, maxBuffer: 380 })
  expect(small.sources(patch, [file, 'file'], 1024).size).toBe(2)
  const body = 'function run(){if(x)return "é"}'
  writeFileSync(join(cwd, file), body)
  git('commit', '-qam', 'Add guard')
  const changed = git('rev-parse', 'HEAD')
  expect(repo.sources(repo.inspect(changed), [file]).get(file)).toEqual({
    before: source,
    after: body,
  })
  git('rm', '-q', file)
  git('commit', '-qm', 'Remove logic')
  expect(
    repo.sources(repo.inspect(git('rev-parse', 'HEAD')), [file]).get(file),
  ).toEqual({ before: body, after: '' })
  expect(repo.sources(repo.inspect(head), ['file']).get('file')?.before).toBe(
    '',
  )
})
import { defaults } from '@commit-fit/domain'
import { vi } from 'vitest'
test('rejects missing git metadata, malformed commit objects and empty errors', async () => {
  vi.resetModules()
  let authors = 'abc'
  vi.doMock('node:child_process', () => ({
    /**
     * Simulate malformed responses and process failures.
     * @param _command - Executable name.
     * @param args - Git arguments.
     * @returns Synthetic process result.
     */
    spawnSync: (_command: string, args: string[]) => ({
      stdout: Buffer.from(
        args.includes('cat-file')
          ? 'invalid'
          : args.includes('log')
            ? authors
            : 'abc',
      ),
      status: args.includes('show') && args.includes('fail') ? 1 : 0,
      stderr: Buffer.alloc(0),
    }),
  }))
  const { repository: create } = await import('./repository.js')
  const git = create('.')
  expect(() => git.inspect('abc')).toThrow('Invalid commit metadata')
  expect(() => git.inspect('fail')).toThrow('Git failed')
  const report = {
    head: 'abc',
    repo: 'test',
    generated: 'now',
    provider: 'offline',
    ...compile([
      analyze({
        id: 'abc',
        subject: 'feat(ui): add widget',
        message: '',
        name: 'A',
        email: 'a',
        parents: [],
        files: [],
        diff: '',
        date: 'now',
      }),
    ]),
  }
  expect(() => git.resolveAuthors(report.commits)).toThrow('author metadata')
  authors = 'abc\0Test\0\0'
  expect(git.resolveAuthors(report.commits)[0]).toMatchObject({
    name: 'Test',
    email: '',
    author: 'Test',
  })
  expect(() => git.rewrite(report)).toThrow('Malformed commit')
  vi.doUnmock('node:child_process')
})
