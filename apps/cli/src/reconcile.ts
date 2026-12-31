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

const totalFields = ['commits', 'authors', 'files', 'added', 'deleted'] as const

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
 * Read a line count, which Git prints as a dash for binary files.
 * @param text - Added or deleted column, if present.
 * @returns The count, or zero when it is not a number.
 */
function lineCount(text: string | undefined) {
  return Number(text) || 0
}

/**
 * Decode a path that Git quoted because of special characters.
 * @param path - Path column as printed.
 * @returns The plain path.
 */
function unquote(path: string) {
  return path.startsWith('"') ? String(JSON.parse(path)) : path
}

/**
 * Read one `--numstat` row. Binary files count no lines.
 * @param row - Tab-separated added, deleted and path columns.
 * @returns The file change.
 */
function numstatRow(row: string) {
  const [added, deleted, ...rest] = row.split('\t')
  return {
    path: unquote(rest.join('\t')),
    added: lineCount(added),
    deleted: lineCount(deleted),
  }
}

/**
 * Read a column that a short row may omit.
 * @param columns - Separated values.
 * @param index - Zero-based column position.
 * @returns The value, or an empty string when the column is missing.
 */
function column(columns: readonly string[], index: number) {
  return columns[index] ?? ''
}

/**
 * Read one commit with its changed files.
 * @param chunk - Header line followed by `--numstat` rows.
 * @returns The commit entry.
 */
function logEntry(chunk: string): LogEntry {
  const rows = chunk.split('\n')
  const header = column(rows, 0).split(field)
  return {
    id: column(header, 0),
    author: column(header, 1).toLowerCase() || column(header, 2),
    month: column(header, 3),
    files: rows
      .slice(1)
      .filter((row) => row.includes('\t'))
      .map(numstatRow),
  }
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
    .map(logEntry)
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
 * Add one commit's file changes to the line totals.
 * @param figures - Figures being accumulated.
 * @param entry - Commit from Git.
 * @param depth - Folder group depth used by the scan.
 * @param paths - Every path seen so far, extended in place.
 * @returns The folder groups this commit touched.
 */
function addFiles(
  figures: Figures,
  entry: LogEntry,
  depth: number,
  paths: Set<string>,
) {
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
  return folders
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
    for (const folder of addFiles(figures, entry, depth, paths))
      increment(figures.folders, folder)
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
 * Add a commit's lines to each month it belongs to.
 * @param monthLines - Lines by month, extended in place.
 * @param commit - Report commit.
 */
function addMonthLines(monthLines: Record<string, number>, commit: Commit) {
  for (const month of keys(commit, 'Month'))
    increment(monthLines, month, commit.added + commit.deleted)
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
    addMonthLines(monthLines, commit)
    for (const file of commit.files)
      increment(folderLines, file.folder, file.added + file.deleted)
  }
  return { monthLines, folderLines }
}

/**
 * List the overall totals that differ between Git and a report.
 * @param git - Figures computed from Git.
 * @param report - Figures the dashboard shows.
 * @returns One line per differing total.
 */
function totalDifferences(git: Figures, report: Figures) {
  return totalFields
    .filter((name) => git[name] !== report[name])
    .map(
      (name) =>
        name +
        ': Git ' +
        String(git[name]) +
        ', report ' +
        String(report[name]),
    )
}

/**
 * List the labels of one grouping whose counts differ, in label order.
 * @param name - Grouping shown in each line.
 * @param git - Counts by label computed from Git.
 * @param report - Counts by label the dashboard shows.
 * @returns One line per differing label.
 */
function groupDifferences(
  name: string,
  git: Record<string, number>,
  report: Record<string, number>,
) {
  const labels = new Set([...Object.keys(git), ...Object.keys(report)])
  return [...labels]
    .sort()
    .map((label) => [label, git[label] ?? 0, report[label] ?? 0] as const)
    .filter(([, left, right]) => left !== right)
    .map(
      ([label, left, right]) =>
        `${name} ${label}: Git ${String(left)}, report ${String(right)}`,
    )
}

/**
 * List every figure that differs between Git and a report.
 * @param git - Figures computed from Git.
 * @param report - Figures the dashboard shows.
 * @returns One line per difference, empty when they agree.
 */
export function differences(git: Figures, report: Figures) {
  return [
    ...totalDifferences(git, report),
    ...groupFields.flatMap((name) =>
      groupDifferences(name, git[name], report[name]),
    ),
  ]
}
