/** @file Query reports saved by a previous scan. */

import { Option, type Command } from 'commander'
import { paths } from '../options.js'
import { output } from '../output.js'
import { count, rate, row, tally, transition, words } from '../presentation.js'
import { matchesSearch, type Commit } from '@commit-fit/domain'
import {
  compareContributors,
  comparisonNote,
  measures,
  measureLabels,
  type Measure,
  reviewHistory,
} from '@commit-fit/reporting'
import { load } from '../report-store.js'

type Options = {
  contributors?: Measure
  priorities?: boolean
  alerts?: boolean
  json?: boolean
  tag?: string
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
  for (const item of review.queue)
    output.write(
      row(
        item.priority,
        item.id.slice(0, 9),
        item.rule,
        item.detail,
        item.reason,
        'Occurrences',
        item.occurrences,
      ),
    )
  for (const item of review.improved)
    output.write(
      row(
        'Reduced',
        item.id.slice(0, 9),
        item.path,
        item.symbol,
        transition(item.before, item.after),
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
  output.write(row(measureLabels[result.metric], comparisonNote(result)))
  for (const person of result.rows) {
    const { hits, eligible } = person.rates[result.metric]
    output.write(
      row(
        person.rank === null ? 'Unranked' : `#${person.rank.toString()}`,
        person.name || person.author,
        rate(hits, eligible),
        words(count(person.testChanges, 'change'), 'adding test lines'),
        words(person.docChanges, 'adding doc lines'),
      ),
    )
  }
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
      (!opts.alerts || c.findings.length) &&
      (!opts.tag || c.tags?.includes(opts.tag)) &&
      matchesSearch(c, text),
  )
  if (opts.contributors)
    printContributors(
      compareContributors(report, rows, opts.contributors),
      opts.json,
    )
  else if (opts.priorities)
    printPriorities(
      reviewHistory(report.commits, report.reporting?.functionComplexity, rows),
      opts.json,
    )
  else if (opts.json) output.json(rows)
  else for (const commit of rows) output.write(describeCommit(commit))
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
