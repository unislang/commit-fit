/** @file Pack and exercise the exact npm archive in a fresh consumer directory with no network. */
import { execFileSync, execSync } from 'node:child_process'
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
import { expect, test } from 'vitest'
import { z } from 'zod'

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
  for (const path of paths) {
    expect(path).toMatch(
      /^(?:package\.json|LICENSE|README\.md|THIRD-PARTY-NOTICES\.txt|dist\/(?:LICENSE|dashboard\.html|[\w-]+\.js))$/,
    )
  }
  return pkg
}

test('the release installs offline with no account and scans a real repository through the npm binary', (t) => {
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
  const credits = readFileSync(join(base, 'THIRD-PARTY-NOTICES.txt'), 'utf8')
  expect(credits).toContain('echarts@')
  expect(credits).toContain('commander@')
  expect(credits).not.toContain('@mastra/core@')
  const version = execSync(
    process.platform === 'win32'
      ? 'node_modules\\.bin\\commit-fit.cmd --version'
      : 'node_modules/.bin/commit-fit --version',
    options,
  )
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
  execFileSync('git', ['add', 'example.ts'], options)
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
  expect(cli('scan', '--limit', '1')).toContain('index.html')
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
  expect(html).not.toContain('<summary>Third-party software notices</summary>')
  const digest = createHash('sha256')
    .update(readFileSync(archive))
    .digest('hex')
  writeFileSync(archive + '.sha256', digest + '  ' + pkg.filename + '\n')
}, 60000)
