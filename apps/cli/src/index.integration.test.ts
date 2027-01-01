/** @file Test CLI behavior on real local repositories and a loopback review service. */

import { describe, it, vi, expect } from 'vitest'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { reportSchema } from '@commit-fit/domain'
import { z } from 'zod'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { gitIn } from './git-runner.fixtures.js'
import { scratch } from './workspace.fixtures.js'

describe('index.ts', () => {
  /**
   * Require the first item of a list.
   * @param items - List expected to hold at least one item.
   * @returns The first item.
   * @throws If the list is empty.
   */
  function first<T>(items: readonly T[]) {
    const [item] = items
    assert.ok(item !== undefined)
    return item
  }

  /**
   * Launch the built CLI inside a fixture directory.
   * @param cwd - Fixture repository.
   * @param args - Command arguments.
   * @returns Child process result.
   */
  function launch(cwd: string, args: readonly string[]) {
    return spawnSync(
      process.execPath,
      [resolve('apps/cli/dist/index.js'), ...args],
      { cwd, encoding: 'utf8' },
    )
  }

  /**
   * Bind successful CLI invocations to a fixture directory.
   * @param cwd - Fixture repository.
   * @returns Runner that returns standard output and throws when the command fails.
   */
  function cliIn(cwd: string) {
    return (...args: string[]) => {
      const result = launch(cwd, args)
      assert.equal(result.status, 0, result.stderr)
      return result.stdout
    }
  }

  /**
   * Bind generated report files to a fixture directory.
   * @param cwd - Fixture repository.
   * @returns Reader of a file in the default output folder, throwing when it is missing.
   */
  function outputIn(cwd: string) {
    return (file: string) =>
      readFileSync(join(cwd, '.commit-fit', file), 'utf8')
  }

  /**
   * Create a history with a side branch, a merge, a revert and a conventional tip.
   * @param cwd - Empty directory that becomes the repository.
   * @returns Git runner with the root, side and tip revision IDs.
   * @throws On write or Git failure.
   */
  function branching(cwd: string) {
    const git = gitIn(cwd)
    /**
     * Record one change in the fixture history.
     * @param path - File to add.
     * @param subject - Commit subject.
     * @param body - Message body, empty for none.
     * @returns Created revision ID.
     * @throws On write or Git failure.
     */
    function commit(path: string, subject: string, body = '') {
      writeFileSync(join(cwd, path), 'const x = eval(input)\n')
      git('add', path)
      git('commit', '-qm', subject, '-m', body)
      return git('rev-parse', 'HEAD')
    }
    git('init', '-q', '-b', 'main')
    git('config', 'user.email', 'test@example.com')
    git('config', 'user.name', 'Test Author')
    git('config', 'commit.gpgsign', 'false')
    git('config', 'core.autocrlf', 'false')
    const root = commit(
      'my file.js',
      'Add </script> widget',
      'Body\n\nSigned-off-by: Example',
    )
    git('switch', '-qc', 'side')
    const other = commit('other.js', 'Add other')
    git('switch', '-q', 'main')
    commit('third.js', 'Fix widget', 'Fixes: ' + root)
    git('merge', '-q', '--no-ff', 'side', '-m', 'Merge side')
    commit('fourth.js', 'Revert other', 'This reverts commit ' + other + '.')
    const tip = commit('last.js', 'fix(core)!: handle Unicode 🦋')
    return { git, root, tip }
  }

  /**
   * Read the tree, parents, subject, body and identities of every revision in one Git call.
   * @param git - Runner bound to the fixture repository.
   * @returns Revision facts by ID.
   * @throws On Git failure.
   */
  function revisions(git: (...args: string[]) => string) {
    const format =
      ['%H', '%T', '%P', '%s', '%b', '%an %ae %at %cn %ce %ct'].join('%x1f') +
      '%x1e'
    const rows = git('log', '--all', '--format=' + format)
      .split('\x1e')
      .map((row) => row.trim())
      .filter(Boolean)
      .map((row) => row.split('\x1f'))
    return new Map(
      rows.map(([id = '', tree, parents, subject, body = '', who]) => [
        id,
        { tree, parents, subject, body: body.trim(), who },
      ]),
    )
  }

  describe('scan', () => {
    it('should review a bare local clone via a configured Mastra profile without a GitHub session', async (t) => {
      const cwd = mkdtempSync(join(tmpdir(), 'fit-local-'))
      const requests: string[] = []
      const completion = JSON.stringify({
        id: 'local',
        object: 'chat.completion',
        created: 1,
        model: 'local-model',
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: JSON.stringify({
                type: 'fix',
                description: 'guard missing input',
                summary: 'Handle absent values.',
                feature: 'Parsing',
                findings: [],
              }),
            },
            finish_reason: 'stop',
          },
        ],
        usage: {
          prompt_tokens: 14,
          completion_tokens: 10,
          total_tokens: 24,
        },
      })
      const server = createServer((request, response) => {
        let body = ''
        request.setEncoding('utf8')
        request.on('data', (chunk: string) => {
          body += chunk
        })
        request.on('end', () => {
          requests.push(body)
          response.setHeader('Content-Type', 'application/json')
          response.end(completion)
        })
      })
      t.onTestFinished(() => {
        server.close()
        rmSync(cwd, { recursive: true, force: true, maxRetries: 3 })
      })
      await new Promise<void>((resolve) =>
        server.listen(0, '127.0.0.1', resolve),
      )
      const address = server.address()
      assert.ok(address)
      assert.ok(typeof address !== 'string')
      /**
       * Prepare a local repository for the loopback test.
       * @param args - Git arguments.
       * @returns Buffered command output.
       * @throws On Git failure.
       */
      const git = (...args: string[]) =>
        execFileSync('git', args, { cwd, stdio: 'pipe' })
      git('init', '-q', '-b', 'main')
      writeFileSync(
        join(cwd, 'parser.ts'),
        'export const parse = (value?:string) => value ?? ""\n',
      )
      git('add', 'parser.ts')
      git(
        '-c',
        'user.name=Local',
        '-c',
        'user.email=local@example.org',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '-qm',
        'Guard input',
      )
      git('clone', '--bare', '--quiet', '.', 'mirror.git')
      writeFileSync(
        join(cwd, 'settings.json'),
        JSON.stringify({
          cache: { directory: 'state', reviews: true },
          providers: {
            local: {
              url: 'http://127.0.0.1:' + String(address.port) + '/v1',
              model: 'local-model',
            },
          },
          github: {
            auth: 'token',
            tokenEnv: 'NO_GITHUB_TOKEN_FOR_TEST',
            executable: 'unavailable-gh',
            envFile: false,
          },
        }),
      )
      writeFileSync(
        join(cwd, 'projects.json'),
        JSON.stringify({
          repositories: [{ name: 'lab/parser', path: 'mirror.git' }],
        }),
      )
      const env = Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) => !key.startsWith('COMMIT_FIT_'),
        ),
      )
      for (let run = 0; run < 2; run++)
        await promisify(execFile)(
          process.execPath,
          [
            resolve('apps/cli/dist/index.js'),
            '--config',
            'settings.json',
            '--out',
            'reports',
            'portfolio',
            'projects.json',
            '--provider',
            'local',
          ],
          { cwd, env },
        )
      const base = join(cwd, 'reports', 'portfolio')
      const { repositories } = z
        .object({ repositories: z.array(z.object({ key: z.string() })) })
        .parse(JSON.parse(readFileSync(join(base, 'portfolio.json'), 'utf8')))
      const { key } = first(repositories)
      assert.ok(key)
      const report = reportSchema.parse(
        JSON.parse(
          readFileSync(
            join(base, 'repositories', key, 'knowledge.json'),
            'utf8',
          ),
        ),
      )
      assert.equal(report.provider, 'local')
      assert.deepEqual(report.reuse, {
        commits: 1,
        reviews: 0,
        analyzed: 0,
        requests: 0,
      })
      assert.equal(report.model, 'local-model')
      const reviewed = first(report.commits)
      assert.equal(reviewed.reviewed, 'full')
      assert.equal(reviewed.summary, 'Handle absent values.')
      assert.equal(requests.length, 1)
      assert.match(String(requests[0]), /parser\.ts/)
    })
    it('should stream a real 2,506-path monorepo import beyond the Git patch buffer and retain trailing alerts', (t) => {
      const cwd = scratch(t, 'fit-many-')
      execFileSync('git', ['init', '-q', '-b', 'main'], { cwd })
      /**
       * Write one fixture object directly to Git.
       * @param content - Blob contents.
       * @returns Object identifier.
       * @throws On Git failure.
       */
      const blob = (content: string) =>
        'data ' + String(Buffer.byteLength(content)) + '\n' + content + '\n'
      const entries = [
        ['frontend/package.json', '{"dependencies":{"vue":"3"}}'],
        ['pnpm-lock.yaml', ''],
        [
          'api/pom.xml',
          '<project><dependencies><dependency><groupId>example</groupId><artifactId>search</artifactId></dependency></dependencies></project>',
        ],
        ['api/App.java', 'class App {}'],
        ['etl/requirements.txt', 'flask==3'],
        ...Array.from({ length: 2500 }, (_, i) => [
          'records/' + String(i % 10) + '/item-' + String(i) + '.txt',
          'x'.repeat(320),
        ]),
        ['zzz.ts', 'function check(){for(;;){for(;;)eval(input)}}'],
      ]
      const commit =
        'commit refs/heads/main\ncommitter Test <test@example.com> 1735000000 +0000\n' +
        blob('feat(data): import\n\nTask: FEAT-341\n')
      const files = entries
        .map(
          ([name, body]) =>
            'M 100644 inline ' + String(name) + '\n' + blob(String(body)),
        )
        .join('')
      execFileSync('git', ['fast-import', '--quiet'], {
        cwd,
        input: commit + files + '\ndone\n',
      })
      writeFileSync(
        join(cwd, 'small.json'),
        JSON.stringify({ git: { maxBuffer: 400000 } }),
      )
      execFileSync(
        process.execPath,
        [resolve('apps/cli/dist/index.js'), 'scan', '--config', 'small.json'],
        { cwd, stdio: 'pipe' },
      )
      /**
       * Read large-scan output for assertions.
       * @param name - Output filename.
       * @returns Published report data.
       * @throws On file access failure.
       */
      const read = (name: string) =>
        readFileSync(join(cwd, '.commit-fit', name), 'utf8')
      const report = reportSchema.parse(JSON.parse(read('knowledge.json')))
      const c = first(report.commits)
      assert.equal(c.files.length, 2506)
      const last = first(c.files.slice(-1))
      assert.equal(last.path, 'zzz.ts')
      assert.equal(first(last.ranges).added, 1)
      assert.deepEqual(c.trailers, ['Task: FEAT-341'])
      assert.deepEqual(c.managers, ['Maven', 'pip', 'pnpm'])
      assert.deepEqual(c.libraries, ['example:search', 'flask', 'vue'])
      assert.ok(
        c.findings.some(
          (f) => f.rule === 'Dynamic execution' && f.detail.includes('zzz.ts'),
        ),
      )
      assert.ok(c.baseline?.findings.some((f) => f.rule === 'Loop nesting'))
      assert.ok(!c.findings.some((f) => f.rule === 'Loop nesting'))
      const summary = z
        .object({
          paths: z.number(),
          skipped: z.number(),
          panels: z.object({ coupling: z.array(z.unknown()) }),
        })
        .parse(JSON.parse(read('insights.json')))
      assert.equal(summary.paths, 2506)
      assert.equal(summary.skipped, 1)
      assert.deepEqual(summary.panels.coupling, [])
    })
    it('should apply configuration, failure thresholds and queries to a branching history', (t) => {
      const cwd = scratch(t, 'fit-scan-')
      branching(cwd)
      const cli = cliIn(cwd)
      const read = outputIn(cwd)
      writeFileSync(
        join(cwd, 'custom.json'),
        JSON.stringify({
          out: 'configured',
          limit: 1,
          analysis: {
            components: [
              {
                match: 'last.js',
                area: 'Platform',
                scope: 'platform',
                feature: 'Runtime',
              },
            ],
            dynamicExecution: false,
          },
          ranges: { lines: [0, 2, 9] },
          git: { context: 0 },
        }),
      )
      cli(
        '--config',
        'custom.json',
        'scan',
        '--sbom-file',
        resolve('examples/dependencies.spdx.json'),
      )
      assert.match(
        readFileSync(join(cwd, 'configured', 'manifest.json'), 'utf8'),
        /"dependencies": 3/,
      )
      const configured = reportSchema.parse(
        JSON.parse(
          readFileSync(join(cwd, 'configured', 'knowledge.json'), 'utf8'),
        ),
      )
      assert.equal(configured.commits.length, 1)
      expect(configured).toMatchObject({
        sbom: { multipleVersions: 1 },
        ranges: { lines: [0, 2, 9] },
      })
      expect(configured.health).toContainEqual(
        expect.objectContaining({ id: 'license-gaps', status: 'review' }),
      )
      const tipCommit = first(configured.commits)
      assert.equal(tipCommit.feature, 'Runtime')
      assert.equal(first(tipCommit.files).area, 'Platform')
      assert.equal(
        tipCommit.findings.some((f) => f.rule === 'Dynamic execution'),
        false,
      )
      const result = launch(cwd, ['scan', '--fail-on', 'high'])
      assert.equal(result.status, 2, result.stderr)
      const report = reportSchema.parse(JSON.parse(read('knowledge.json')))
      const profile = first(report.profiles)
      assert.equal(profile.review, true)
      assert.equal(profile.count, 5)
      const oldest = first(report.commits)
      expect(oldest).toMatchObject({ added: 1, complexity: { measured: 1 } })
      assert.match(read('alerts.json'), /my file\.js:1/)
      const added = first(oldest.files)
      assert.equal(added.path, 'my file.js')
      assert.deepEqual(added.ranges, [
        { oldStart: 0, newStart: 1, added: 1, deleted: 0 },
      ])
      assert.equal(
        first(report.commits.slice(-1)).title,
        'fix(core)!: handle Unicode 🦋',
      )
      assert.equal([...read('index.html').matchAll(/<\/script>/g)].length, 2)
      assert.match(cli('query', 'widget', '--alerts'), /Dynamic execution/)
    })
  })

  describe('rewrite', () => {
    it('should refuse a partial scan, preview by default and preserve the commit graph on a new branch', (t) => {
      const cwd = scratch(t, 'fit-rewrite-')
      const { git, tip } = branching(cwd)
      const cli = cliIn(cwd)
      const read = outputIn(cwd)
      cli('scan', '--limit', '2')
      assert.equal(launch(cwd, ['rewrite', '--branch', 'partial']).status, 1)
      cli('scan')
      const report = reportSchema.parse(JSON.parse(read('knowledge.json')))
      assert.equal(report.commits.length, 6)
      assert.match(cli('rewrite'), /Preview only/)
      cli('rewrite', '--branch', 'review')
      assert.equal(git('rev-parse', 'HEAD'), tip)
      const map = z
        .record(z.string(), z.string())
        .parse(JSON.parse(read('mapping.json')))
      const log = revisions(git)
      const ids = report.commits.map((c) => c.id)
      expect(Object.keys(map).sort()).toEqual([...ids].sort())
      const rewritten = ids.map((id) => log.get(String(map[id])))
      const expected = report.commits.map((c) => ({
        ...log.get(c.id),
        subject: c.title,
        parents: c.parents.map((parent) => map[parent]).join(' '),
      }))
      expect(expected.map((entry) => entry.tree)).not.toContain(undefined)
      expect(rewritten).toEqual(expected)
      assert.equal(launch(cwd, ['rewrite', '--branch', 'review']).status, 1)
      assert.equal(git('rev-parse', 'review'), map[tip])
    })
  })

  describe('license', () => {
    it('should display the distributed license and offer help without a subcommand', async (t) => {
      const original = process.argv
      const code = process.exitCode
      t.onTestFinished(() => {
        process.argv = original
        process.exitCode = code
        vi.resetModules()
      })
      process.argv = ['node', 'commit-fit', 'license']
      vi.resetModules()
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      await import('./index.js')
      expect(log).toHaveBeenCalledExactlyOnceWith(
        readFileSync('LICENSE', 'utf8').trimEnd(),
      )
      vi.resetModules()
      process.argv = ['node', 'commit-fit']
      const { Command } = await import('commander')
      const parse = vi
        .spyOn(Command.prototype, 'parseAsync')
        .mockRejectedValue(
          new Error(
            "Cannot find package '@mastra/core' imported from the reviewer",
          ),
        )
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      await import('./index.js')
      expect(parse).toHaveBeenCalledExactlyOnceWith([
        'node',
        'commit-fit',
        '--help',
      ])
      expect(error).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('--include=optional'),
      )
    })
  })
})
