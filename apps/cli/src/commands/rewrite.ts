/** @file Preview title changes and optionally create a separate local branch. */

import type { Command } from 'commander'
import { paths } from '../options.js'
import { output } from '../output.js'
import { count, transition, words } from '../presentation.js'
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
        output.write(
          words(change.id.slice(0, 9), transition(change.before, change.after)),
        )
      const summary = branch
        ? `Created refs/heads/${branch}`
        : 'Preview only. Use --branch NAME to create a new branch.'
      output.write(words(`${count(changes.length, 'title change')}.`, summary))
      if (branch) save(out, 'mapping.json', JSON.stringify(mapping, null, 2))
    })
}
