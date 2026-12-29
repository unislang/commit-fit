/** @file Recompute the dashboard overview figures from Git and list where a saved report differs. */

import { keys, type Report, type Commit } from '@commit-fit/domain'
import { selectionSummary } from '@commit-fit/reporting'

/** Totals and per-group commit counts that the dashboard overview shows. */
export type Figures = {
  commits: number
  authors: number
  files: number
  added: number
  deleted: number
  months: Record<string, number>
  folders: Record<string, number>
  authorCommits: Record<string, number>
  /** Lines added plus deleted per author month. */
  monthLines: Record<string, number>
  /** Lines added plus deleted per folder group, from each file's own counts. */
  folderLines: Record<string, number>
}

const groupFields = [
  'months',
  'folders',
  'authorCommits',
  'monthLines',
  'folderLines',
] as const

/** One commit as `git log` reports it. */
export type LogEntry = {
  id: string
  author: string
  month: string
  files: { path: string; added: number; deleted: number }[]
}

const record = '\x1e'
const field = '\x1f'

/**
 * Build `git log` arguments that read history the way the scanner does:
 * every reachable commit, merges compared with their first parent, renames
 * as a deletion and an addition, identities after the mailmap, and the
 * month in the author's own time zone. It shares no code with the scanner.
 * @param head - Revision the report was scanned at.
 * @returns Arguments for `git`.
 */
export function logArgs(head: string) {
  return [
    ...['-c', 'core.quotePath=false', '-c', 'log.showSignature=false'],
    ...['log', '--no-color', '--no-renames', '--diff-merges=first-parent'],
    ...['--numstat', '--date=format:%Y-%m'],
    '--format=' + record + '%H' + field + '%aE' + field + '%aN' + field + '%ad',
    head,
  ]
}

/**
 * Read one `--numstat` row. Binary files count no lines.
 * @param row - Tab-separated added, deleted and path columns.
 * @returns The file change.
 */
function numstatRow(row: string) {
  const [added = '', deleted = '', ...rest] = row.split('\t')
  const quoted = rest.join('\t')
  const path = quoted.startsWith('"') ? String(JSON.parse(quoted)) : quoted
  return { path, added: Number(added) || 0, deleted: Number(deleted) || 0 }
}

/**
 * Parse the output of `git log` run with {@link logArgs}.
 * @param output - Raw log text.
 * @returns One entry per commit. The author is the lowercased email, or the
 * name when the email is empty, as in reports.
 */
export function parseLog(output: string): LogEntry[] {
  return output
    .split(record)
    .filter((chunk) => chunk.trim())
    .map((chunk) => {
      const [header = '', ...rows] = chunk.split('\n')
      const [id = '', email = '', name = '', month = ''] = header.split(field)
      return {
        id,
        author: email.toLowerCase() || name,
        month,
        files: rows.filter((row) => row.includes('\t')).map(numstatRow),
      }
    })
}

/**
 * Name a path's folder group the way reports do.
 * @param path - Repository-relative path.
 * @param depth - Number of leading directories in a group.
 * @returns The folder group, or `(root)` for top-level files.
 */
export function folderOf(path: string, depth: number) {
  return path.split('/').slice(0, -1).slice(0, depth).join('/') || '(root)'
}

/**
 * Add to a label's count.
 * @param counts - Counts by label.
 * @param label - Label to increase.
 * @param amount - Amount to add, one by default.
 */
function increment(counts: Record<string, number>, label: string, amount = 1) {
  counts[label] = (counts[label] ?? 0) + amount
}

/**
 * Create figures with every count at zero.
 * @param commits - Number of commits.
 * @returns Empty figures.
 */
function empty(commits: number): Figures {
  return {
    ...{ commits, authors: 0, files: 0, added: 0, deleted: 0 },
    ...{ months: {}, folders: {}, authorCommits: {} },
    ...{ monthLines: {}, folderLines: {} },
  }
}

/**
 * Total the overview figures from Git log entries.
 * @param entries - Commits from {@link parseLog}.
 * @param depth - Folder group depth used by the scan.
 * @returns Figures computed without the scanner.
 */
export function figuresOf(entries: readonly LogEntry[], depth: number) {
  const figures = empty(entries.length)
  const paths = new Set<string>()
  for (const entry of entries) {
    increment(figures.months, entry.month)
    increment(figures.authorCommits, entry.author)
    increment(figures.monthLines, entry.month, 0)
    const folders = new Set<string>()
    for (const { path, added, deleted } of entry.files) {
      const folder = folderOf(path, depth)
      paths.add(path)
      folders.add(folder)
      figures.added += added
      figures.deleted += deleted
      increment(figures.monthLines, entry.month, added + deleted)
      increment(figures.folderLines, folder, added + deleted)
    }
    for (const folder of folders) increment(figures.folders, folder)
  }
  figures.authors = Object.keys(figures.authorCommits).length
  figures.files = paths.size
  return figures
}

/**
 * Compute the overview figures from a report through the dashboard's own
 * summary and grouping functions.
 * @param report - Saved scan, of which only the commits are read.
 * @returns Figures as the dashboard shows them for the whole history.
 */
export function reportFigures(report: Pick<Report, 'commits'>): Figures {
  const { commits } = report
  const byFolder = selectionSummary(commits, (c) => keys(c, 'Folder'), true)
  const byAuthor = selectionSummary(commits, (c) => keys(c, 'Author'))
  /**
   * Keep only the commit count of each group.
   * @param groups - Counts and flags by label.
   * @returns Commit counts by label.
   */
  const totals = (groups: ReadonlyMap<string, { total: number }>) =>
    Object.fromEntries([...groups].map(([label, { total }]) => [label, total]))
  return {
    ...empty(commits.length),
    authors: byFolder.authors.size,
    files: byFolder.files,
    added: byFolder.added,
    deleted: byFolder.deleted,
    months: totals(byFolder.months),
    folders: totals(byFolder.groups),
    authorCommits: totals(byAuthor.groups),
    ...lineGroups(commits),
  }
}

/**
 * Sum lines per month from each commit and per folder group from each file,
 * the counts the time chart and the activity map add up.
 * @param commits - Report commits.
 * @returns Lines by month and by folder group.
 */
function lineGroups(commits: Commit[]) {
  const { monthLines, folderLines } = empty(0)
  for (const commit of commits) {
    for (const month of keys(commit, 'Month'))
      increment(monthLines, month, commit.added + commit.deleted)
    for (const file of commit.files)
      increment(folderLines, file.folder, file.added + file.deleted)
  }
  return { monthLines, folderLines }
}

/**
 * List every figure that differs between Git and a report.
 * @param git - Figures computed from Git.
 * @param report - Figures the dashboard shows.
 * @returns One line per difference, empty when they agree.
 */
export function differences(git: Figures, report: Figures) {
  const found: string[] = []
  for (const name of [
    'commits',
    'authors',
    'files',
    'added',
    'deleted',
  ] as const)
    if (git[name] !== report[name])
      found.push(
        name +
          ': Git ' +
          String(git[name]) +
          ', report ' +
          String(report[name]),
      )
  for (const name of groupFields) {
    const labels = new Set([
      ...Object.keys(git[name]),
      ...Object.keys(report[name]),
    ])
    for (const label of [...labels].sort()) {
      const [left, right] = [git[name][label] ?? 0, report[name][label] ?? 0]
      if (left !== right)
        found.push(
          `${name} ${label}: Git ${String(left)}, report ${String(right)}`,
        )
    }
  }
  return found
}
