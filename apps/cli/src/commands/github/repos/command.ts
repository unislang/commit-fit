/** @file Register the GitHub repos subcommand, which lists visible repositories. */

import { output } from '../../../output.js'
import { lines } from '../../../presentation.js'
import { api, connection, type GithubContext } from '../session.js'

/**
 * Register the repository list for the configured or named owners.
 * @param context - Root program and GitHub group of this invocation.
 */
export function registerRepos(context: GithubContext) {
  context.group
    .command('repos')
    .description('List repositories available to the active account')
    .option('--org <owners...>', 'filter by organization or personal account')
    .action(async (options: { org?: string[] }) => {
      output.write(
        lines(
          await api(context).repositories(
            options.org ?? connection(context).organizations,
          ),
        ),
      )
    })
}
