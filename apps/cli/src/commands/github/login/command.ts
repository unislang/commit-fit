/** @file Register the GitHub login subcommand, which authorizes GitHub CLI. */

import { api, type GithubContext } from '../session.js'

/**
 * Register browser authorization through GitHub CLI.
 * @param context - Root program and GitHub group of this invocation.
 */
export function registerLogin(context: GithubContext) {
  context.group
    .command('login')
    .description('Authorize GitHub CLI in the browser')
    .action(() => {
      api(context).login()
    })
}
