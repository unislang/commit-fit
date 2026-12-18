/** @file Query reports saved by a previous scan. */

import type { Command } from 'commander'
import { paths } from '../options.js'
import { clean } from '@commit-fit/analysis'
import { matchesSearch } from '@commit-fit/domain'
import { load } from '../report-store.js'
/**
 * Install the local knowledge search command.
 * @param cli - Root Commander instance.
 */
export function registerQuery(cli: Command) {
  cli
    .command('query [text]')
    .description('Search commit records, authors, paths and review findings')
    .option('--alerts', 'show flagged changes only')
    .option('--tag <label>', 'match an exact change tag')
    .option('--json', 'emit matching records')
    .action(
      (
        text: string = '',
        opts: { alerts?: boolean; json?: boolean; tag?: string },
      ) => {
        const rows = load(paths(cli).out).commits.filter(
          (c) =>
            (!opts.alerts || c.findings.length) &&
            (!opts.tag || c.tags?.includes(opts.tag)) &&
            matchesSearch(c, text),
        )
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
