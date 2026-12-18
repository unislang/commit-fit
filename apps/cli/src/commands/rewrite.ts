/** @file Preview title changes and optionally create a separate local branch. */

import type { Command } from 'commander'
import { paths } from '../options.js'
import { clean } from '@commit-fit/analysis'
import { repository } from '@commit-fit/git'
import { load, save } from '../report-store.js'
/**
 * Install the rewrite command and its opt-in branch flag.
 * @param cli - Root Commander instance.
 */
export function registerRewrite(cli: Command) {
  cli
    .command('rewrite')
    .description('Preview planned titles or create a separate branch')
    .option('--branch <name>', 'write to a new local branch')
    .action(({ branch }: { branch?: string }) => {
      const { out, repo, settings } = paths(cli)
      const report = load(out)
      const { mapping, changes } = repository(repo, settings.git).rewrite(
        report,
        branch,
      )
      for (const change of changes)
        console.log(
          change.id.slice(0, 9),
          clean(change.before),
          '→',
          change.after,
        )
      console.log(
        String(changes.length) +
          ' title changes. ' +
          (branch
            ? 'Created refs/heads/' + branch
            : 'Preview only. Use --branch NAME to create a new branch.'),
      )
      if (branch) save(out, 'mapping.json', JSON.stringify(mapping, null, 2))
    })
}
