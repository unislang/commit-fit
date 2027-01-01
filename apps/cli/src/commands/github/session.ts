/** @file Resolve the connection, client and inventory that the GitHub subcommands share. */

import { resolve } from 'node:path'
import type { Command } from 'commander'
import { githubSchema } from '@commit-fit/domain'
import { github } from '../../github.js'
import { logger, LogLevel } from '../../logger.js'
import { paths } from '../../options.js'
import { output } from '../../output.js'
import { row } from '../../presentation.js'
import { save } from '../../report-store.js'

/** Commander instances that carry the options of one GitHub invocation. */
export interface GithubContext {
  /** Root program with the repository, output and configuration options. */
  cli: Command
  /** GitHub group with the host and token file options. */
  group: Command
}

/**
 * Log organizations that could not be listed and fail the invocation.
 * @param gaps - Owners whose repositories were not visible.
 */
function reportGaps(gaps: readonly string[]) {
  if (!gaps.length) return
  logger.log(
    LogLevel.Error,
    row('Unable to list organizations', gaps.join(', ')),
    { command: 'github' },
  )
  process.exitCode = 1
}

/**
 * Resolve GitHub overrides while binding custom token variables to their configured host.
 * @param context - Root program and GitHub group of this invocation.
 * @returns Validated connection settings.
 * @throws For invalid options or a host change with a custom token variable.
 */
export function connection(context: GithubContext) {
  const { settings } = paths(context.cli)
  const config = settings.github
  const flags = context.group.opts<{ hostname?: string; envFile?: string }>()
  const selected = githubSchema.parse({ ...config, ...flags })
  if (selected.hostname !== config.hostname && config.tokenEnv)
    throw Error('Set github.hostname in the same config as github.tokenEnv')
  return selected
}

/**
 * Construct the client only when a GitHub command runs.
 * @param context - Root program and GitHub group of this invocation.
 * @returns A connection scoped to this invocation.
 * @throws If connection settings are invalid.
 */
export function api(context: GithubContext) {
  return github(connection(context), paths(context.cli).settings.cache)
}

/**
 * Persist the visible inventory and set a failing exit code for coverage gaps.
 * @param context - Root program and GitHub group of this invocation.
 * @param owners - Organization filters or the configured defaults.
 * @param client - Session shared with a subsequent scan.
 * @returns The inventory saved on disk.
 * @throws If account lookup or publication fails.
 */
export async function discover(
  context: GithubContext,
  owners?: string[],
  client: Pick<ReturnType<typeof github>, 'discover'> = api(context),
) {
  const config = connection(context)
  const inventory = await client.discover(owners ?? config.organizations)
  const { out } = paths(context.cli)
  save(out, 'github-inventory.json', JSON.stringify(inventory, null, 2))
  output.write(resolve(out, 'github-inventory.json'))
  reportGaps(inventory.gaps)
  return inventory
}
