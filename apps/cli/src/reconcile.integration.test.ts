/** @file Check that a real offline scan matches Git on a repository built to break naive counting. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { defaults } from '@commit-fit/domain'
import { scanHistory } from './scan-history.js'
import {
  differences,
  figuresOf,
  logArgs,
  parseLog,
  reportFigures,
} from './reconcile.js'

describe('reconcile.ts', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'cf-reconcile-'))
  const a = { name: 'A', email: 'a@example.com' }
  const sam = { name: 'Sam', email: 'Sam@Example.com' }
  const alias = { name: 'Sam Alias', email: 'sam.alias@example.com' }

  /**
   * Run Git in the fixture repository.
   * @param args - Git arguments.
   * @param env - Extra environment, such as author and dates.
   * @returns Command output.
   * @throws For fixture Git failures.
   */
  function git(args: string[], env: Record<string, string> = {}) {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, ...env },
    })
  }

  /**
   * Write fixture files, creating their folders.
   * @param files - Contents by repository path.
   */
  function write(files: Record<string, string | Uint8Array>) {
    for (const [path, contents] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true })
      writeFileSync(join(cwd, path), contents)
    }
  }

  /**
   * Commit the staged tree as an author at a fixed time.
   * @param who - Author name and email.
   * @param date - ISO author and committer date with its offset.
   * @param stage - Whether to stage the working tree first.
   */
  function commit(who: typeof a, date: string, stage = true) {
    if (stage) git(['add', '-A'])
    git(['commit', '-q', '--allow-empty', '-m', 'Change at ' + date], {
      ...{ GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email },
      ...{ GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    })
  }

  /**
   * Turn a file into a symlink in the index only, so the fixture works on
   * systems without symlink support.
   * @param path - File to retype.
   * @param target - Link target.
   */
  function retype(path: string, target: string) {
    const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], {
      cwd,
      input: target,
      encoding: 'utf8',
    }).trim()
    git(['update-index', '--cacheinfo', '120000,' + blob + ',' + path])
  }

  /** Build eight commits that cover the cases counting can get wrong. */
  function build() {
    january()
    february()
    march()
  }

  /** Create the repository with the first two commits, both in January. */
  function january() {
    git(['init', '-q', '-b', 'main'])
    git(['config', 'commit.gpgsign', 'false'])
    git(['config', 'core.autocrlf', 'false'])
    git(['config', 'user.name', 'Committer'])
    git(['config', 'user.email', 'committer@example.com'])
    write({
      'README.md': 'one\ntwo\n',
      'src/app/main.ts': 'export const a = 1\n',
    })
    commit(a, '2026-01-10T10:00:00+00:00')
    write({ 'assets/logo.png': new Uint8Array([0, 1, 2, 0]) })
    write({ 'docs/guía de uso.md': 'hola\n' })
    // Late on 31 January at UTC-5 is already February in UTC.
    commit(sam, '2026-01-31T23:30:00-05:00')
  }

  /** Rename under a mailmap alias, then branch, and commit empty on main. */
  function february() {
    write({ '.mailmap': 'Sam <sam@example.com> <sam.alias@example.com>\n' })
    git(['mv', 'src/app/main.ts', 'src/app/entry.ts'])
    commit(alias, '2026-02-03T09:00:00+00:00')
    git(['switch', '-q', '-c', 'feature'])
    write({ 'lib/util.ts': 'a\nb\nc\n' })
    commit(a, '2026-02-10T12:00:00+02:00')
    git(['switch', '-q', 'main'])
    commit(a, '2026-02-11T00:00:00+00:00')
  }

  /** Merge the branch, delete and edit files, then change a file's type. */
  function march() {
    git(['merge', '-q', '--no-ff', '--no-edit', 'feature'], {
      ...{ GIT_AUTHOR_NAME: a.name, GIT_AUTHOR_EMAIL: a.email },
      ...{ GIT_COMMITTER_NAME: a.name, GIT_COMMITTER_EMAIL: a.email },
      ...{ GIT_AUTHOR_DATE: '2026-03-01T00:00:00+00:00' },
      GIT_COMMITTER_DATE: '2026-03-01T00:00:00+00:00',
    })
    rmSync(join(cwd, 'README.md'))
    write({ 'docs/guía de uso.md': 'hola\nadiós\n' })
    commit(
      { name: 'Sam', email: 'sam@example.com' },
      '2026-03-15T08:00:00+00:00',
    )
    // A type change is one statistics row but two patch sections.
    retype('lib/util.ts', '../src/app/entry.ts')
    commit(a, '2026-03-20T00:00:00+00:00', false)
  }

  // Counted by hand from the eight commits above.
  const expected = {
    commits: 8,
    authors: 2,
    files: 7,
    added: 14,
    deleted: 6,
    months: { '2026-01': 2, '2026-02': 3, '2026-03': 3 },
    folders: { '(root)': 3, src: 2, assets: 1, docs: 2, lib: 3 },
    authorCommits: { 'a@example.com': 5, 'sam@example.com': 3 },
    monthLines: { '2026-01': 4, '2026-02': 6, '2026-03': 10 },
    folderLines: { '(root)': 5, src: 3, assets: 0, docs: 2, lib: 10 },
  }

  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  afterAll(() => {
    rmSync(cwd, { recursive: true, force: true })
  })

  build()

  describe('figuresOf', () => {
    it('should count the fixture from Git as counted by hand', () => {
      const entries = parseLog(git(logArgs('HEAD')))
      expect(figuresOf(entries, defaults.analysis.folderDepth)).toEqual(
        expected,
      )
    })
  })

  describe('reportFigures', () => {
    it('should show the hand-counted figures for a real offline scan', async () => {
      const report = await scanHistory(cwd, { provider: 'offline' }, vi.fn())
      expect(reportFigures(report)).toEqual(expected)
    }, 60000)
  })

  describe('differences', () => {
    it('should find nothing between Git and a real offline scan', async () => {
      const report = await scanHistory(cwd, { provider: 'offline' }, vi.fn())
      const entries = parseLog(git(logArgs(report.head)))
      const fromGit = figuresOf(entries, defaults.analysis.folderDepth)
      expect(differences(fromGit, reportFigures(report))).toEqual([])
    }, 60000)
  })
})
