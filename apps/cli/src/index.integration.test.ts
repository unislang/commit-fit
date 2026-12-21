/** @file Test CLI behavior on real local repositories and a loopback review service. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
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

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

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
      assert.ok(address && typeof address !== 'string')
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
      const key = repositories[0]?.key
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
      assert.equal(report.commits[0]?.reviewed, 'full')
      assert.equal(report.commits[0].summary, 'Handle absent values.')
      assert.equal(requests.length, 1)
      assert.match(String(requests[0]), /parser\.ts/)
    })
    it('should stream a real 2,506-path monorepo import beyond the Git patch buffer and retains trailing alerts', (t) => {
      const cwd = mkdtempSync(join(tmpdir(), 'fit-many-'))
      t.onTestFinished(() => {
        rmSync(cwd, { recursive: true, force: true })
      })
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
      const c = report.commits[0]
      assert.equal(c?.files.length, 2506)
      assert.equal(c.files.at(-1)?.path, 'zzz.ts')
      assert.equal(c.files.at(-1)?.ranges[0]?.added, 1)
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
  })

  describe('rewrite', () => {
    it('should preserve the commit graph through scan, query and rewrite', (t) => {
      const cwd = mkdtempSync(join(tmpdir(), 'fit-test-'))
      t.onTestFinished(() => {
        rmSync(cwd, { recursive: true, force: true })
      })
      /**
       * Run Git in the temporary history fixture.
       * @param args - Git arguments.
       * @returns Trimmed command output.
       * @throws On Git failure.
       */
      const git = (...args: string[]) =>
        execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
      /**
       * Launch the built CLI inside the fixture directory.
       * @param args - Command arguments.
       * @returns Child process result.
       */
      const run = (...args: string[]) =>
        spawnSync(
          process.execPath,
          [resolve('apps/cli/dist/index.js'), ...args],
          {
            cwd,
            encoding: 'utf8',
          },
        )
      /**
       * Require a successful CLI invocation.
       * @param args - Command arguments.
       * @returns Captured standard output.
       * @throws If the command failed.
       */
      function cli(...args: string[]) {
        const r = run(...args)
        assert.equal(r.status, 0, r.stderr)
        return r.stdout
      }
      git('init', '-q', '-b', 'main')
      git('config', 'user.email', 'test@example.com')
      git('config', 'user.name', 'Test Author')
      git('config', 'commit.gpgsign', 'false')
      git('config', 'core.autocrlf', 'false')
      /**
       * Record one change in the fixture history.
       * @param path - File to add.
       * @param subject - Commit subject.
       * @param body - Optional message body.
       * @returns Created revision ID.
       * @throws On write or Git failure.
       */
      function commit(path: string, subject: string, body?: string) {
        writeFileSync(join(cwd, path), 'const x = eval(input)\n')
        git('add', path)
        git('commit', '-qm', subject, ...(body ? ['-m', body] : []))
        return git('rev-parse', 'HEAD')
      }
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
      assert.equal(configured.sbom?.multipleVersions, 1)
      assert.equal(
        configured.health?.find((c) => c.id === 'license-gaps')?.status,
        'review',
      )
      assert.equal(configured.commits[0]?.feature, 'Runtime')
      assert.equal(configured.commits[0].files[0]?.area, 'Platform')
      assert.deepEqual(configured.ranges?.lines, [0, 2, 9])
      assert.equal(
        configured.commits[0].findings.some(
          (f) => f.rule === 'Dynamic execution',
        ),
        false,
      )
      cli('scan', '--limit', '2')
      assert.equal(run('rewrite', '--branch', 'partial').status, 1)
      const result = run('scan', '--fail-on', 'high')
      assert.equal(result.status, 2, result.stderr)
      /**
       * Load generated fixture output.
       * @param file - Report filename.
       * @returns Contents of the generated file.
       * @throws If the file cannot be read.
       */
      const read = (file: string) =>
        readFileSync(join(cwd, '.commit-fit', file), 'utf8')
      const report = reportSchema.parse(JSON.parse(read('knowledge.json')))
      assert.equal(report.profiles[0]?.review, true)
      assert.equal(report.profiles[0].count, 5)
      assert.equal(report.commits[0]?.added, 1)
      assert.equal(report.commits[0].complexity?.measured, 1)
      assert.match(read('alerts.json'), /my file\.js:1/)
      assert.equal(report.commits[0].files[0]?.path, 'my file.js')
      assert.deepEqual(report.commits[0].files[0].ranges, [
        { oldStart: 0, newStart: 1, added: 1, deleted: 0 },
      ])
      assert.equal(
        report.commits.at(-1)?.title,
        'fix(core)!: handle Unicode 🦋',
      )
      assert.equal(read('index.html').match(/<\/script>/g)?.length, 2)
      assert.match(cli('query', 'widget', '--alerts'), /Dynamic execution/)
      assert.match(cli('rewrite'), /Preview only/)
      cli('rewrite', '--branch', 'review')
      assert.equal(git('rev-parse', 'HEAD'), tip)
      const map = z
        .record(z.string(), z.string())
        .parse(JSON.parse(read('mapping.json')))
      for (const c of report.commits) {
        const next = map[c.id]
        assert.ok(next)
        /**
         * Read revision metadata with a custom Git format.
         * @param id - Revision ID.
         * @param f - Format expression.
         * @returns Formatted Git output.
         * @throws On Git failure.
         */
        const show = (id: string, f: string) =>
          git('show', '-s', '--format=' + f, id)
        assert.equal(show(next, '%s'), c.title)
        assert.equal(show(next, '%P'), c.parents.map((x) => map[x]).join(' '))
        for (const f of ['%T', '%b', '%an %ae %at %cn %ce %ct'])
          assert.equal(show(next, f), show(c.id, f))
      }
      assert.equal(run('rewrite', '--branch', 'review').status, 1)
      assert.equal(git('rev-parse', 'review'), map[tip])
    })
  })

  describe('license', () => {
    it('should display the distributed license and offers help without a subcommand', async (t) => {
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
