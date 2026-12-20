/** @file Query reports saved by a previous scan. */

import { Option, type Command } from 'commander'
import { paths } from '../options.js'
import { clean } from '@commit-fit/analysis'
import { matchesSearch } from '@commit-fit/domain'
import {
  compareContributors,
  comparisonNote,
  measures,
  measureLabels,
  type Measure,
  reviewHistory,
} from '@commit-fit/reporting'
import { load } from '../report-store.js'
/**
 * Display ranked evidence and improvements for matching commits.
 * @param review - Analysis ordered against the full report history.
 * @param json - Request structured output for automation.
 */
function printPriorities(
  review: ReturnType<typeof reviewHistory>,
  json = false,
) {
  if (json) console.log(JSON.stringify(review, null, 2))
  else {
    console.log('Baseline observations · ' + String(review.inventory))
    for (const item of review.queue)
      console.log(
        clean(
          [
            item.priority,
            item.id.slice(0, 9),
            item.rule,
            item.detail,
            item.reason,
            'Occurrences',
            String(item.occurrences),
          ].join(' · '),
        ),
      )
    for (const row of review.improved)
      console.log(
        clean(
          [
            'Reduced',
            row.id.slice(0, 9),
            row.path,
            row.symbol,
            String(row.before) + ' → ' + String(row.after),
          ].join(' · '),
        ),
      )
  }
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
    console.log(JSON.stringify(result, null, 2))
    return
  }
  console.log(measureLabels[result.metric] + ' · ' + comparisonNote(result))
  for (const row of result.rows) {
    const { hits, eligible } = row.rates[result.metric]
    console.log(
      clean(
        [
          row.rank === null ? 'Unranked' : '#' + String(row.rank),
          row.name || row.author,
          eligible
            ? String(hits) +
              '/' +
              String(eligible) +
              ' (' +
              ((100 * hits) / eligible).toFixed(1) +
              '%)'
            : 'No observations',
          String(row.testChanges) + ' changes adding test lines',
          String(row.docChanges) + ' adding doc lines',
        ].join(' · '),
      ),
    )
  }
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
    .action(
      (
        text: string = '',
        opts: {
          contributors?: Measure
          priorities?: boolean
          alerts?: boolean
          json?: boolean
          tag?: string
        },
      ) => {
        const report = load(paths(cli).out)
        const rows = report.commits.filter(
          (c) =>
            (!opts.alerts || c.findings.length) &&
            (!opts.tag || c.tags?.includes(opts.tag)) &&
            matchesSearch(c, text),
        )
        if (opts.contributors) {
          printContributors(
            compareContributors(report, rows, opts.contributors),
            opts.json,
          )
          return
        }
        if (opts.priorities) {
          const review = reviewHistory(
            report.commits,
            report.reporting?.functionComplexity,
            rows,
          )
          printPriorities(review, opts.json)
          return
        }
        if (opts.json) console.log(JSON.stringify(rows, null, 2))
        else
          for (const c of rows)
            console.log(
              clean(
                [
                  c.id.slice(0, 10),
                  c.date.slice(0, 10),
                  c.name,
                  c.title,
                  ...(c.tags ?? []).map((tag) => '[' + tag + ']'),
                  c.complexity
                    ? 'CC ' +
                      String(c.complexity.before) +
                      ' → ' +
                      String(c.complexity.after) +
                      ' (Δ ' +
                      String(c.complexity.delta) +
                      ')'
                    : '',
                  ...c.findings.map((f) => f.rule),
                ].join('  '),
              ),
            )
      },
    )
}
