/** @file Register the GitHub discover subcommand, which saves an inventory without source. */

import { discover, type GithubContext } from '../session.js'

/**
 * Register inventory discovery for the configured or named organizations.
 * @param context - Root program and GitHub group of this invocation.
 */
export function registerDiscover(context: GithubContext) {
  context.group
    .command('discover')
    .description('Save a GitHub inventory without downloading source')
    .option('--org <owners...>', 'inventory these organizations')
    .action(async (options: { org?: string[] }) => {
      await discover(context, options.org)
    })
}
