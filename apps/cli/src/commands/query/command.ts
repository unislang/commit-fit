/** @file Query reports saved by a previous scan. */

import { Option, type Command } from 'commander'
import { paths } from '../../options.js'
import { output } from '../../output.js'
import {
  text,
  rate,
  row,
  tally,
  transition,
  words,
} from '../../presentation.js'
import { matchesSearch, type Commit, type Report } from '@commit-fit/domain'
import {
  compareContributors,
  comparisonNote,
  measures,
  type Measure,
  reviewHistory,
} from '@commit-fit/reporting'
import { load } from '../../report-store.js'

type Options = {
  contributors?: Measure
  priorities?: boolean
  alerts?: boolean
  json?: boolean
  tag?: string
}

/**
 * Print each line as its own result row.
 * @param rows - Preformatted lines in display order.
 */
function writeAll(rows: readonly string[]) {
  for (const line of rows) output.write(line)
}

/**
 * Display ranked evidence and improvements for matching commits.
 * @param review - Analysis ordered against the full report history.
 * @param json - Request structured output for automation.
 */
function printPriorities(
  review: ReturnType<typeof reviewHistory>,
  json = false,
) {
  if (json) {
    output.json(review)
    return
  }
  output.write(row('Baseline observations', review.inventory))
  writeAll(
    review.queue.map((item) =>
      row(
        item.priority,
        item.id.slice(0, 9),
        item.rule,
        item.detail,
        item.reason,
        'Occurrences',
        item.occurrences,
      ),
    ),
  )
  writeAll(
    review.improved.map((item) =>
      row(
        'Reduced',
        item.id.slice(0, 9),
        item.path,
        item.symbol,
        transition(item.before, item.after),
      ),
    ),
  )
}

/**
 * Show one rate with its denominator and separate test and documentation contributions.
 * @param result - Scoped contributor evidence ordered by one selected signal.
 * @param json - Emit all measures and example IDs for offline reporting.
 */
function printContributors(
  result: ReturnType<typeof compareContributors>,
  json = false,
) {
  if (json) {
    output.json(result)
    return
  }
  output.write(row(text(result.metric), comparisonNote(result, text)))
  writeAll(
    result.rows.map((person) => {
      const { hits, eligible } = person.rates[result.metric]
      return row(
        person.rank === null ? text('unranked') : `#${person.rank.toString()}`,
        person.name || person.author,
        rate(hits, eligible),
        text('testChanges', { count: person.testChanges }),
        text('docChanges', { count: person.docChanges }),
      )
    }),
  )
}

/**
 * Compose one compact commit line from the available evidence.
 * @param commit - A saved revision matching the active filters.
 * @returns A single terminal-safe line.
 */
function describeCommit(commit: Commit) {
  const { id, date, name, title, tags, complexity, findings } = commit
  return words(
    id.slice(0, 10),
    date.slice(0, 10),
    name,
    title,
    ...(tags ?? []).map((tag) => `[${tag}]`),
    complexity
      ? `CC ${transition(complexity.before, complexity.after)} (Δ ${complexity.delta.toString()})`
      : '',
    tally(findings, (finding) => finding.rule),
  )
}

/**
 * Apply the alert filter when it is active.
 * @param commit - Saved revision.
 * @param opts - Active filters.
 * @returns Whether the revision passes the filter.
 */
function passesAlerts(commit: Commit, opts: Options) {
  return !opts.alerts || commit.findings.length > 0
}

/**
 * Apply the exact tag filter when it is active.
 * @param commit - Saved revision.
 * @param opts - Active filters.
 * @returns Whether the revision passes the filter.
 */
function passesTag(commit: Commit, opts: Options) {
  return !opts.tag || Boolean(commit.tags?.includes(opts.tag))
}

/**
 * Rank the matching findings against the full report history.
 * @param report - Saved scan.
 * @param rows - Revisions matching the active filters.
 * @returns Ranked evidence and measured improvements.
 */
function prioritize(report: Report, rows: Commit[]) {
  return reviewHistory(
    report.commits,
    report.reporting?.functionComplexity,
    rows,
  )
}

/**
 * List matching revisions as records or as one line each.
 * @param rows - Revisions matching the active filters.
 * @param json - Request structured output for automation.
 */
function printCommits(rows: Commit[], json = false) {
  if (json) output.json(rows)
  else writeAll(rows.map(describeCommit))
}

/**
 * Filter saved revisions and dispatch the requested representation.
 * @param cli - Root command with the report directory.
 * @param text - Free text search term.
 * @param opts - Filters and output selection.
 * @throws If the saved report is missing or invalid.
 */
function runQuery(cli: Command, text: string, opts: Options) {
  const report = load(paths(cli).out)
  const rows = report.commits.filter(
    (c) =>
      passesAlerts(c, opts) && passesTag(c, opts) && matchesSearch(c, text),
  )
  if (opts.contributors)
    printContributors(
      compareContributors(report, rows, opts.contributors),
      opts.json,
    )
  else if (opts.priorities) printPriorities(prioritize(report, rows), opts.json)
  else printCommits(rows, opts.json)
}

/**
 * Install the local knowledge search command.
 * @param cli - Root Commander instance.
 */
export function registerQuery(cli: Command) {
  cli
    .command('query [text]')
    .description('Search commit records, authors, paths and review findings')
    .addOption(
      new Option(
        '--contributors <measure>',
        'compare contributor evidence within the selection',
      )
        .choices(measures)
        .conflicts('priorities'),
    )
    .option('--alerts', 'show flagged changes only')
    .option(
      '--priorities',
      'rank findings with history and show measured improvements',
    )
    .option('--tag <label>', 'match an exact change tag')
    .option('--json', 'emit matching records')
    .action((text: string = '', opts: Options) => {
      runQuery(cli, text, opts)
    })
}
