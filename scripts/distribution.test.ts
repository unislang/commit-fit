/** @file Pack and exercise the exact npm archive in a fresh consumer directory with no network. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { execFileSync, execSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  copyFileSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'

describe('distribution.ts', () => {
  /**
   * Create an archive and reject packaging drift before installation.
   * @returns The validated version and archive filename.
   * @throws If npm fails or includes unexpected files.
   */
  function pack() {
    const raw = execSync(
      'npm pack ./dist/package --pack-destination ./dist --json --ignore-scripts --offline',
      { encoding: 'utf8' },
    )
    const [pkg] = z
      .tuple([
        z.object({
          name: z.literal('commit-fit'),
          filename: z.string().regex(/^commit-fit-[\w.-]+\.tgz$/),
          version: z.string(),
          files: z.array(z.object({ path: z.string() })),
        }),
      ])
      .parse(JSON.parse(raw))
    const paths = pkg.files.map((file) => file.path)
    expect(paths).toContain('dist/index.js')
    expect(paths).toContain('THIRD-PARTY-NOTICES.txt')
    expect(paths).toContain('dist/web-tree-sitter.wasm')
    expect(paths).toContain('dist/tree-sitter-python.wasm')
    for (const path of paths) {
      expect(path).toMatch(
        /^(?:package\.json|LICENSE|README\.md|THIRD-PARTY-NOTICES\.txt|dist\/(?:LICENSE|dashboard\.html|[\w-]+\.(?:js|wasm)))$/,
      )
    }
    return pkg
  }

  /**
   * Capture installed command output with JSON diagnostics, including failures.
   * @param entry - Installed Node.js entry point.
   * @param cwd - Sample repository with one committed source.
   * @param env - Consumer environment without local configuration.
   * @param args - Command and options to run.
   * @returns Process status and both output streams.
   */
  function runLogged(
    entry: string,
    cwd: string,
    env: NodeJS.ProcessEnv,
    ...args: string[]
  ) {
    return spawnSync(process.execPath, [entry, ...args], {
      cwd,
      windowsHide: true,
      encoding: 'utf8',
      env: { ...env, COMMIT_FIT_LOG_FORMAT: 'json' },
    })
  }

  /**
   * Check published scan counts against artifacts even below the progress interval.
   * @param entry - Installed Node.js entry point.
   * @param cwd - Sample repository with one committed source.
   * @param env - Consumer environment without local configuration.
   * @throws If CLI output or saved alerts cannot be read as JSON.
   */
  function checkScanStreams(
    entry: string,
    cwd: string,
    env: NodeJS.ProcessEnv,
  ) {
    const scan = runLogged(entry, cwd, env, 'scan', '--limit', '1')
    expect(scan.status).toBe(0)
    expect(scan.stdout).toContain('index.html')
    const events = scan.stderr
      .trim()
      .split(/\r?\n/)
      .map((line): unknown => JSON.parse(line))
    const saved = readFileSync(join(cwd, '.commit-fit', 'alerts.json'), 'utf8')
    const alerts = z.array(z.unknown()).parse(JSON.parse(saved))
    expect(events.at(-1)).toMatchObject({
      command: 'scan',
      commits: 1,
      alerts: alerts.length,
    })
  }

  /**
   * Verify independent result and diagnostic streams in the installed executable.
   * @param entry - Installed Node.js entry point.
   * @param cwd - Sample repository with one committed source.
   * @param env - Consumer environment without local configuration.
   * @throws If the installed CLI writes invalid JSON.
   */
  function checkImpactStreams(
    entry: string,
    cwd: string,
    env: NodeJS.ProcessEnv,
  ) {
    const result = runLogged(entry, cwd, env, 'impact', '--json')
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      modules: [{ path: 'example.ts' }],
    })
    expect(JSON.parse(result.stderr)).toMatchObject({
      command: 'impact',
      modules: 1,
      tests: 0,
    })
    const graph = runLogged(entry, cwd, env, 'impact', '--mermaid')
    expect(graph.status).toBe(0)
    expect(graph.stdout).toMatch(/^flowchart LR/)
    expect(graph.stdout).not.toContain('"msg"')
    expect(JSON.parse(graph.stderr)).toMatchObject({ command: 'impact' })
    const error = runLogged(entry, cwd, env, 'impact', '--mermaid', '--json')
    expect(error.status).toBe(1)
    expect(error.stdout).toBe('')
    expect(JSON.parse(error.stderr)).toMatchObject({
      component: 'commander',
      level: 50,
    })
  }

  // The parts of a saved report that show how the sample Python file was measured.
  const knowledge = z.object({
    commits: z.array(
      z.object({
        files: z.array(
          z.object({
            path: z.string(),
            complexity: z
              .object({
                after: z.number(),
                observations: z
                  .array(z.object({ kind: z.string(), after: z.number() }))
                  .optional(),
              })
              .optional(),
            unmeasured: z.string().optional(),
          }),
        ),
      }),
    ),
  })

  /**
   * Check that the installed release measured the sample Python file through
   * the bundled tree-sitter grammar.
   * @param cwd - Sample repository after a scan.
   * @throws If the saved report cannot be read as JSON.
   */
  function checkPython(cwd: string) {
    const saved = readFileSync(
      join(cwd, '.commit-fit', 'knowledge.json'),
      'utf8',
    )
    const { commits } = knowledge.parse(JSON.parse(saved))
    const python = commits[0]?.files.find((f) => f.path === 'tasks.py')
    expect(python).toMatchObject({
      complexity: {
        after: 2,
        observations: [{ kind: 'Long Parameter List', after: 6 }],
      },
    })
    expect(python?.unmeasured).toBeUndefined()
  }

  const versionCommand =
    process.platform === 'win32'
      ? 'node_modules\\.bin\\commit-fit.cmd --version'
      : 'node_modules/.bin/commit-fit --version'
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('pack', () => {
    it('should install the release offline and scan a real repository', (t) => {
      const pkg = pack()
      const cwd = mkdtempSync(join(tmpdir(), 'commit fit consumer-'))
      t.onTestFinished(() => {
        rmSync(cwd, { recursive: true, force: true, maxRetries: 3 })
      })
      const archive = join('dist', pkg.filename)
      copyFileSync(archive, join(cwd, 'release.tgz'))
      const env = Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) =>
            !/^(?:COMMIT_FIT_|GITHUB_|GH_|NODE_PATH$|NPM_CONFIG_)/i.test(key),
        ),
      )
      const options = { cwd, encoding: 'utf8', env, windowsHide: true } as const
      writeFileSync(join(cwd, 'package.json'), '{"private":true}')
      execSync(
        'npm install --offline --omit=optional --cache ./cache --ignore-scripts --no-fund --no-audit --no-save ./release.tgz',
        options,
      )
      const base = join(cwd, 'node_modules', 'commit-fit')
      const entry = join(base, 'dist', 'index.js')
      const manifest = readFileSync(join(base, 'package.json'), 'utf8')
      expect(manifest).not.toMatch(
        /workspace:|"scripts"|"private"|"devDependencies"/,
      )
      expect(manifest).toContain('unislang/commit-fit.git')
      const terms = readFileSync('LICENSE', 'utf8').trim()
      expect(readFileSync(join(base, 'LICENSE'), 'utf8').trim()).toBe(terms)
      const credits = readFileSync(
        join(base, 'THIRD-PARTY-NOTICES.txt'),
        'utf8',
      )
      expect(credits).toContain('echarts@')
      expect(credits).toContain('commander@')
      expect(credits).toContain('pino@')
      expect(credits).not.toContain('@mastra/core@')
      expect(credits).toContain('web-tree-sitter@')
      expect(credits).toContain('tree-sitter-python@')
      expect(credits).not.toContain('tree-sitter-typescript@')
      const version = execSync(versionCommand, options)
      expect(version.trim()).toBe(pkg.version)
      /**
       * Run the installed application outside the workspace.
       * @param args - CLI arguments.
       * @returns Standard output.
       * @throws On nonzero exit.
       */
      const cli = (...args: string[]) =>
        execFileSync(process.execPath, [entry, ...args], options)
      expect(cli()).toContain('Quick start')
      expect(cli('license').trim()).toBe(terms)
      execFileSync('git', ['init', '-q', '-b', 'main'], options)
      writeFileSync(join(cwd, 'example.ts'), 'export const label = "demo"\n')
      writeFileSync(
        join(cwd, 'tasks.py'),
        'def schedule(start, end, zone, owner, repeat, notify):\n    if start:\n        return end\n    return zone\n',
      )
      execFileSync('git', ['add', 'example.ts', 'tasks.py'], options)
      execFileSync(
        'git',
        [
          '-c',
          'user.name=Example',
          '-c',
          'user.email=demo@example.org',
          '-c',
          'commit.gpgsign=false',
          'commit',
          '-qm',
          'feat: offline sample',
        ],
        options,
      )
      checkImpactStreams(entry, cwd, env)
      checkScanStreams(entry, cwd, env)
      checkPython(cwd)
      expect(cli('query', 'offline sample', '--json')).toContain('example.ts')
      expect(cli('rewrite')).toContain('Preview only')
      const html = readFileSync(join(cwd, '.commit-fit', 'index.html'), 'utf8')
      expect(html).toContain('Copyright © 2026 Robert Lindley')
      expect(html).not.toMatch(
        /__REPORT_JSON__|__VENDOR_NOTICES__|__LICENSE_TEXT__/,
      )
      const downloads = [
        ...html.matchAll(
          /download="[^"]+"\s+href="data:text\/plain;charset=utf-8;base64,([^"]+)"/g,
        ),
      ].map((m) => Buffer.from(String(m[1]), 'base64').toString('utf8'))
      expect(downloads[0]?.trim()).toBe(terms)
      expect(downloads[1]).toContain('echarts@')
      expect(html).not.toContain(
        '<summary>Third-party software notices</summary>',
      )
      const digest = createHash('sha256')
        .update(readFileSync(archive))
        .digest('hex')
      writeFileSync(archive + '.sha256', digest + '  ' + pkg.filename + '\n')
    }, 60000)
  })
})
