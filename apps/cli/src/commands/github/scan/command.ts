/** @file Register the GitHub scan subcommand, which scans named, discovered or inventoried repositories. */

import type { Command } from 'commander'
import {
  githubInventorySchema,
  type GitHubSettings,
  type GithubInventory,
} from '@commit-fit/domain'
import { github } from '../../../github.js'
import { readJson } from '../../../json-file.js'
import { paths } from '../../../options.js'
import {
  publishPortfolio,
  type PortfolioOptions,
} from '../../../portfolio-runner.js'
import { limits } from '../../scan-limits.js'
import { connection, discover, type GithubContext } from '../session.js'

type ScanOptions = PortfolioOptions & {
  sbom?: boolean
  compareSecrets?: boolean
  org?: string[]
  inventory?: string
  includeForks?: boolean
  includeArchived?: boolean
}

/**
 * Reject a scan that names more than one source of repositories.
 * @param names - Repositories given as arguments.
 * @param options - Inventory and organization flags.
 * @throws If arguments, an inventory or organizations are combined.
 */
function requireOneSource(names: readonly string[], options: ScanOptions) {
  const sources = [names.length, options.inventory, options.org]
  if (sources.filter(Boolean).length > 1)
    throw Error('Choose one source of repositories')
}

/**
 * Prefer an explicit command flag over the configured policy.
 * @param flag - Flag value, absent when the user did not pass it.
 * @param configured - Policy from the configuration file.
 * @returns The effective setting.
 */
function preferFlag(flag: boolean | undefined, configured: boolean) {
  return flag ?? configured
}

/**
 * Apply discovery and metadata flags to the configured connection.
 * @param config - Validated connection settings.
 * @param options - Scan flags.
 * @returns Connection settings for this scan.
 */
function scanConnection(config: GitHubSettings, options: ScanOptions) {
  return {
    ...config,
    includeArchived: preferFlag(
      options.includeArchived,
      config.includeArchived,
    ),
    includeForks: preferFlag(options.includeForks, config.includeForks),
    compareSecrets: preferFlag(options.compareSecrets, config.compareSecrets),
    sbom: preferFlag(options.sbom, config.sbom),
  }
}

/**
 * List scan targets from an inventory, the arguments or the configuration.
 * @param inventory - Discovered or loaded inventory, if one was selected.
 * @param names - Repositories given as arguments.
 * @param config - Connection settings with default repositories.
 * @returns Named targets, with discovery metadata when available.
 */
function scanTargets(
  inventory: GithubInventory | undefined,
  names: readonly string[],
  config: GitHubSettings,
) {
  if (inventory)
    return inventory.repositories.map((entry) => ({ name: entry.name, entry }))
  const listed = names.length ? names : config.repositories
  return listed.map((name) => ({ name }))
}

/**
 * Discover organizations or load a saved inventory when the scan asks for one.
 * @param context - Root program and GitHub group of this invocation.
 * @param options - Inventory and organization flags.
 * @param client - Session shared with the scan.
 * @returns The selected inventory, or undefined for named repositories.
 * @throws If discovery fails or the saved inventory is invalid.
 */
async function scanInventory(
  context: GithubContext,
  options: ScanOptions,
  client: ReturnType<typeof github>,
) {
  if (options.org) return discover(context, options.org, client)
  if (options.inventory)
    return githubInventorySchema.parse(readJson(options.inventory))
  return undefined
}

/**
 * Declare the scan subcommand with its source, policy and shared scan options.
 * @param group - GitHub group that owns the subcommand.
 * @returns The subcommand, ready for an action.
 */
function declare(group: Command) {
  return limits(
    group
      .command('scan [repositories...]')
      .option(
        '--inventory <path>',
        'scan a previously discovered GitHub inventory',
      )
      .option('--org <owners...>', 'discover and scan these organizations')
      .option('--include-forks', 'include forks from discovery')
      .option(
        '--include-archived',
        'include archived repositories from discovery',
      )
      .option(
        '--compare-secrets',
        'compare repository Actions and Dependabot secret update dates',
      )
      .option('--no-compare-secrets', 'skip secret metadata access')
      .option('--sbom', 'include the current GitHub dependency graph')
      .option('--no-sbom', 'skip GitHub dependency graph downloads')
      .description(
        'Scan repositories by name, organization or discovery inventory',
      ),
  )
}

/**
 * Scan the selected repositories through one client and publish the portfolio.
 * @param context - Root program and GitHub group of this invocation.
 * @param names - Repositories given as arguments.
 * @param options - Scan flags.
 * @throws If sources are combined, discovery fails or publication fails.
 */
async function scan(
  context: GithubContext,
  names: string[],
  options: ScanOptions,
) {
  const config = connection(context)
  requireOneSource(names, options)
  const selected = scanConnection(config, options)
  const client = github(selected, paths(context.cli).settings.cache)
  const inventory = await scanInventory(context, options, client)
  const targets = scanTargets(inventory, names, config)
  await publishPortfolio(paths(context.cli), targets, options, {
    connection: selected,
    inventory,
    remote: client,
  })
}

/**
 * Register the scan of repositories named, discovered or listed in an inventory.
 * @param context - Root program and GitHub group of this invocation.
 */
export function registerGithubScan(context: GithubContext) {
  declare(context.group).action((names: string[], options: ScanOptions) =>
    scan(context, names, options),
  )
}
