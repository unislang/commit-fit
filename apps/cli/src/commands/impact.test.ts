/** @file Validate revision pinning, optional coverage and user-facing evidence in a real repository. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Command } from 'commander'
import { expect, test, vi } from 'vitest'
import { registerImpact } from './impact.js'

test('traces consumers beyond a package boundary and rejects misattributed execution', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fit-impact-'))
  t.onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true })
  })
  /**
   * Run Git on the test fixture.
   * @param args - Command arguments.
   * @returns Trimmed command result.
   */
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  /**
   * Invoke a fresh Commander handler with the fixture root.
   * @param args - Impact options.
   * @returns The most recent line of output.
   */
  async function run(...args: string[]) {
    const cli = new Command().option('--repo <dir>', 'root', dir)
    registerImpact(cli)
    await cli.parseAsync(['impact', ...args], { from: 'user' })
    return String(log.mock.lastCall?.[0])
  }
  git('init', '-q')
  git('config', 'core.autocrlf', 'false')
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.org')
  git('config', 'commit.gpgsign', 'false')
  mkdirSync(join(dir, 'lib'))
  writeFileSync(
    join(dir, 'lib/package.json'),
    '{"name":"lib","main":"./entry.js"}',
  )
  writeFileSync(join(dir, 'lib/entry.ts'), 'export const a=1\n')
  writeFileSync(
    join(dir, 'service.ts'),
    "import {a} from 'lib'\nexport const result=a\n",
  )
  writeFileSync(join(dir, 'other.test.ts'), '')
  git('add', '.')
  git('commit', '-qm', 'base')
  expect(await run()).toContain('root inventory')
  writeFileSync(join(dir, 'lib/entry.ts'), 'export const a=2\n')
  writeFileSync(join(dir, 'other.test.ts'), '// unrelated')
  git('commit', '-qam', 'fix')
  const id = git('rev-parse', 'HEAD')
  writeFileSync(join(dir, 'service.ts'), '// uncommitted')
  expect(await run()).toContain('2 without a test path')
  expect(await run('--mermaid')).toContain('n0 --> n1')
  expect(await run('--file', 'lib/entry.ts')).toContain('1 test edits outside')
  const file = join(dir, 'coverage-final.json')
  writeFileSync(
    file,
    JSON.stringify({
      'lib/entry.ts': {
        statementMap: { 0: { start: { line: 1 } } },
        s: { 0: 0 },
      },
    }),
  )
  const opts = ['--coverage', file, '--coverage-commit', id]
  expect(
    JSON.parse(await run(id.slice(0, 9), '--json', ...opts)),
  ).toMatchObject({
    id,
    coverageCommit: id,
    outsideTests: ['other.test.ts'],
    modules: [
      { path: 'lib/entry.ts', coverage: { status: 'zero', missedAdded: [1] } },
      { path: 'service.ts', coverage: { status: 'unknown' } },
    ],
  })
  expect(await run(...opts, '--coverage-root', dir)).toContain(
    'Missed added lines 1',
  )
  await expect(run('--coverage', file)).rejects.toThrow('full selected')
  await expect(run('--coverage-commit', id)).rejects.toThrow('Pair')
  await expect(run(git('rev-parse', 'HEAD^'), ...opts)).rejects.toThrow('Pair')
  const shallow = join(dir, 'copy')
  git('clone', '--quiet', '--depth', '1', '--no-local', dir, shallow)
  const cli = new Command().option('--repo <dir>', 'root', shallow)
  registerImpact(cli)
  await expect(cli.parseAsync(['impact'], { from: 'user' })).rejects.toThrow(
    'shallow boundary',
  )
})
