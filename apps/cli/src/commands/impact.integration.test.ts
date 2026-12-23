/** @file Validate revision pinning, optional coverage and user-facing evidence in a real repository. */

import {
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
  type TestContext,
} from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CoverageStatus } from '@commit-fit/analysis'
import { Command } from 'commander'
import { LogLevel } from '../logger.js'
import { createOutput } from '../output.js'
import { registerImpact } from './impact.js'

describe('impact.ts', () => {
  /**
   * Commit a package, its consumer and an unrelated test, then change the package.
   * @param dir - Temporary fixture root.
   * @param git - Git runner scoped to the fixture.
   * @returns The new revision under test.
   * @throws If the fixture cannot be written or committed.
   */
  function seed(dir: string, git: (...args: string[]) => string) {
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
    writeFileSync(join(dir, 'lib/entry.ts'), 'export const a=2\n')
    writeFileSync(join(dir, 'other.test.ts'), '// unrelated')
    git('commit', '-qam', 'fix')
    const id = git('rev-parse', 'HEAD')
    writeFileSync(join(dir, 'service.ts'), '// uncommitted')
    return id
  }

  /**
   * Prepare an isolated repository and command runner for this test.
   * @param t - Test lifecycle that owns the temporary checkout.
   * @returns A runner and the revision to inspect.
   * @throws If creating the repository fails.
   */
  function fixture(t: TestContext) {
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
    const log = vi.fn()
    const diagnostics = { log: vi.fn() }
    const writer = createOutput({ log, table: vi.fn() })
    /**
     * Invoke a fresh Commander handler with the fixture root.
     * @param args - Impact options.
     * @returns The most recent line of output.
     */
    async function run(...args: string[]) {
      const cli = new Command().option('--repo <dir>', 'root', dir)
      registerImpact(cli, diagnostics, writer)
      await cli.parseAsync(['impact', ...args], { from: 'user' })
      return String(log.mock.lastCall?.[0])
    }
    return { dir, git, run, diagnostics, log, id: seed(dir, git) }
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('registerImpact', () => {
    it('should trace consumers beyond a package boundary using only committed sources', async (t) => {
      const { run, git } = fixture(t)
      expect(await run(git('rev-parse', 'HEAD^'))).toContain('root inventory')
      expect(await run()).toContain('2 without a test path')
      expect(await run('--mermaid')).toContain('n0 --> n1')
      expect(await run('--file', 'lib/entry.ts')).toContain(
        '1 test edit outside',
      )
    })
    it('should report line evidence only when the coverage commit matches', async (t) => {
      const { run, dir, id, git } = fixture(t)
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
          {
            path: 'lib/entry.ts',
            coverage: { status: CoverageStatus.Zero, missedAdded: [1] },
          },
          { path: 'service.ts', coverage: { status: CoverageStatus.Unknown } },
        ],
      })
      expect(await run(...opts, '--coverage-root', dir)).toContain(
        'Missed added lines 1',
      )
      await expect(run('--coverage', file)).rejects.toThrow('full selected')
      await expect(run('--coverage-commit', id)).rejects.toThrow('Pair')
      await expect(run(git('rev-parse', 'HEAD^'), ...opts)).rejects.toThrow(
        'Pair',
      )
    })
    it('should reject missing parent history at a shallow boundary', async (t) => {
      const { dir, git } = fixture(t)
      const shallow = join(dir, 'copy')
      git('clone', '--quiet', '--depth', '1', '--no-local', dir, shallow)
      const cli = new Command().option('--repo <dir>', 'root', shallow)
      registerImpact(cli)
      await expect(
        cli.parseAsync(['impact'], { from: 'user' }),
      ).rejects.toThrow('shallow boundary')
    })
    it('should keep analysis metadata separate from each requested format', async (t) => {
      const { run, diagnostics, log, id } = fixture(t)
      expect(await run('--mermaid')).toMatch(/^flowchart LR/)
      expect(JSON.parse(await run('--json'))).toMatchObject({ id })
      expect(await run()).toMatch(/^Impact /)
      expect(log).toHaveBeenCalledTimes(3)
      expect(diagnostics.log).toHaveBeenCalledTimes(3)
      expect(diagnostics.log).toHaveBeenCalledTimes(3)
      expect(diagnostics.log).toHaveBeenCalledWith(
        LogLevel.Debug,
        'Impact analysis complete',
        { command: 'impact', commit: id, modules: 2, tests: 0 },
      )
    })
  })
})
