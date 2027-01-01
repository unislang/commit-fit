/** @file Register the GitHub status subcommand, which prints the active login. */

import { output } from '../../../output.js'
import { api, type GithubContext } from '../session.js'

/**
 * Register the report of the account that GitHub CLI is signed in to.
 * @param context - Root program and GitHub group of this invocation.
 */
export function registerStatus(context: GithubContext) {
  context.group
    .command('status')
    .description('Print the current GitHub login')
    .action(async () => {
      output.write(await api(context).status())
    })
}
