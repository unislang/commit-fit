/** @file Register the GitHub command group and the subcommands that share its host options. */

import type { Command } from 'commander'
import { registerDiscover } from './discover/index.js'
import { registerLogin } from './login/index.js'
import { registerOrgs } from './orgs/index.js'
import { registerRepos } from './repos/index.js'
import { registerGithubScan } from './scan/index.js'
import { registerStatus } from './status/index.js'

/**
 * Register the GitHub group and its subcommands without initiating authentication.
 * @param cli - Root Commander instance.
 */
export function registerGithub(cli: Command) {
  const group = cli
    .command('github')
    .description('Connect with GitHub via GitHub CLI')
    .option('--hostname <host>', 'GitHub host')
    .option(
      '--env-file <file>',
      'GitHub token file, relative to working directory',
    )
  const context = { cli, group }
  registerDiscover(context)
  registerLogin(context)
  registerStatus(context)
  registerOrgs(context)
  registerRepos(context)
  registerGithubScan(context)
}
