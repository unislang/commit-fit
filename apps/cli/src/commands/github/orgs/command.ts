/** @file Register the GitHub orgs subcommand, which lists organization memberships. */

import { output } from '../../../output.js'
import { lines } from '../../../presentation.js'
import { api, type GithubContext } from '../session.js'

/**
 * Register the list of organizations the active account belongs to.
 * @param context - Root program and GitHub group of this invocation.
 */
export function registerOrgs(context: GithubContext) {
  context.group
    .command('orgs')
    .description('List accessible organization memberships')
    .action(async () => {
      output.write(lines(await api(context).organizations()))
    })
}
