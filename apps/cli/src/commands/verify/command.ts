/** @file Check that a saved report's overview figures match the repository's Git history. */

import { execFileSync } from 'node:child_process'
import type { Command } from 'commander'
import type { Report } from '@commit-fit/domain'
import { paths } from '../../options.js'
import { output } from '../../output.js'
import { row } from '../../presentation.js'
import { load } from '../../report-store.js'
import {
  differences,
  figuresOf,
  logArgs,
  parseLog,
  reportFigures,
  type Figures,
  type LogEntry,
} from '../../reconcile.js'

/** Runs Git in a repository and returns its output. */
export type GitRun = (repo: string, args: string[]) => string

/**
 * Run Git with enough buffer for a long `--numstat` log.
 * @param repo - Repository path.
 * @param args - Git arguments.
 * @returns Standard output.
 * @throws When Git fails.
 */
const runGit: GitRun = (repo, args) =>
  execFileSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    windowsHide: true,
  })

/**
 * Match Git's commits to what the scan could see: only the scanned commits
 * of a limited scan, and no files for a commit at a shallow boundary, whose
 * diff the scan could not read.
 * @param entries - Commits from Git.
 * @param report - Saved scan.
 * @returns Entries comparable with the report.
 */
function scope(entries: readonly LogEntry[], report: Report) {
  const scanned = new Set(report.commits.map(({ id }) => id))
  const shallow = new Set(
    report.commits.filter((c) => c.diffUnavailable).map(({ id }) => id),
  )
  return entries
    .filter(({ id }) => !report.activity?.limited || scanned.has(id))
    .map((entry) => (shallow.has(entry.id) ? { ...entry, files: [] } : entry))
}

/**
 * Print every difference, or the confirmed totals when there is none.
 * Differences set exit status 2.
 * @param found - Differences between Git and the report.
 * @param fromGit - Figures computed from Git.
 */
function printOutcome(found: readonly string[], fromGit: Figures) {
  for (const difference of found) output.write(difference)
  if (found.length) process.exitCode = 2
  else
    output.write(
      row(
        'Report matches Git',
        fromGit.commits.toLocaleString('en-US') + ' commits',
        fromGit.authors.toLocaleString('en-US') + ' authors',
        fromGit.files.toLocaleString('en-US') + ' files',
        '+' + fromGit.added.toLocaleString('en-US'),
        '−' + fromGit.deleted.toLocaleString('en-US'),
      ),
    )
}

/**
 * Compare the saved report with Git and print the result. Differences set
 * exit status 2.
 * @param cli - Root command carrying the repository and output options.
 * @param git - Git runner, replaceable in tests.
 * @returns The differences, empty when the report matches Git.
 * @throws When the report cannot be read or Git fails.
 */
export function runVerify(cli: Command, git: GitRun = runGit) {
  const { repo, out, settings } = paths(cli)
  const report = load(out)
  const entries = scope(parseLog(git(repo, logArgs(report.head))), report)
  const fromGit = figuresOf(entries, settings.analysis.folderDepth)
  const found = differences(fromGit, reportFigures(report))
  printOutcome(found, fromGit)
  return found
}

/**
 * Install the report verification command.
 * @param cli - Root Commander instance.
 */
export function registerVerify(cli: Command) {
  cli
    .command('verify')
    .description(
      'Check the saved report against Git: commits, authors, files, lines and monthly, folder and author counts',
    )
    .action(() => {
      runVerify(cli)
    })
}
