/** @file Wire Commander to local manifests, GitHub discovery and portfolio publication. */

import { logger, LogLevel } from '../logger.js'
import { output } from '../output.js'
import { lines, row } from '../presentation.js'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  publishPortfolio,
  type PortfolioOptions as Options,
} from '../portfolio-runner.js'
import { z } from 'zod'
import type { Command } from 'commander'
import {
  githubSchema,
  repositoryName,
  githubInventorySchema,
  type GitHubSettings,
  type GithubInventory,
} from '@commit-fit/domain'
import { github } from '../github.js'
import { paths } from '../options.js'
import { save } from '../report-store.js'

const manifest = z.strictObject({
  repositories: z
    .array(z.strictObject({ name: repositoryName, path: z.string().min(1) }))
    .min(1),
})
/**
 * Offer the same health, inference and history options for each scan mode.
 * @param command - Scan subcommand being configured.
 * @returns The extended subcommand.
 */
function limits(command: Command) {
  return command
    .option(
      '--fail-on-health <level>',
      'exit 2 for health reviews at medium or high severity',
    )
    .option('--provider <name>', 'review profile for all repositories')
    .option('-n, --limit <count>', 'maximum commits per repository', (value) =>
      z.coerce.number().int().positive().parse(value),
    )
}
type ScanOptions = Options & {
  sbom?: boolean
  compareSecrets?: boolean
  org?: string[]
  inventory?: string
  includeForks?: boolean
  includeArchived?: boolean
}

/**
 * Read JSON that an editor may have saved with a byte order mark.
 * @param file - JSON document path.
 * @returns Parsed content before validation.
 * @throws If the file is unreadable or malformed.
 */
function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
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
 * Register portfolio and GitHub commands without initiating authentication.
 * @param cli - Root Commander instance.
 */
export function registerPortfolio(cli: Command) {
  limits(
    cli
      .command('portfolio <manifest>')
      .description('Scan local repositories listed in a JSON manifest'),
  ).action(async (file: string, options: Options) => {
    const data = manifest.parse(readJson(file))
    await publishPortfolio(
      paths(cli),
      data.repositories.map((t) => ({
        name: t.name,
        path: resolve(dirname(file), t.path),
      })),
      options,
    )
  })
  const group = cli
    .command('github')
    .description('Connect with GitHub via GitHub CLI')
    .option('--hostname <host>', 'GitHub host')
    .option(
      '--env-file <file>',
      'GitHub token file, relative to working directory',
    )
  /**
   * Resolve GitHub overrides while binding custom token variables to their configured host.
   * @returns Validated connection settings.
   * @throws For invalid options or a host change with a custom token variable.
   */
  const connection = () => {
    const { settings } = paths(cli)
    const config = settings.github
    const flags = group.opts<{ hostname?: string; envFile?: string }>()
    const selected = githubSchema.parse({ ...config, ...flags })
    if (selected.hostname !== config.hostname && config.tokenEnv)
      throw Error('Set github.hostname in the same config as github.tokenEnv')
    return selected
  }
  /**
   * Construct the client only when a GitHub command runs.
   * @returns A connection scoped to this invocation.
   * @throws If connection settings are invalid.
   */
  const api = () => github(connection(), paths(cli).settings.cache)
  /**
   * Persist the visible inventory and set a failing exit code for coverage gaps.
   * @param owners - Organization filters or the configured defaults.
   * @param client - Session shared with a subsequent scan.
   * @returns The inventory saved on disk.
   * @throws If account lookup or publication fails.
   */
  async function discover(owners?: string[], client = api()) {
    const config = connection()
    const inventory = await client.discover(owners ?? config.organizations)
    const { out } = paths(cli)
    save(out, 'github-inventory.json', JSON.stringify(inventory, null, 2))
    output.write(resolve(out, 'github-inventory.json'))
    reportGaps(inventory.gaps)
    return inventory
  }
  /**
   * Discover organizations or load a saved inventory when the scan asks for one.
   * @param options - Inventory and organization flags.
   * @param client - Session shared with the scan.
   * @returns The selected inventory, or undefined for named repositories.
   * @throws If discovery fails or the saved inventory is invalid.
   */
  async function scanInventory(
    options: ScanOptions,
    client: ReturnType<typeof github>,
  ) {
    if (options.org) return discover(options.org, client)
    if (options.inventory)
      return githubInventorySchema.parse(readJson(options.inventory))
    return undefined
  }
  group
    .command('discover')
    .description('Save a GitHub inventory without downloading source')
    .option('--org <owners...>', 'inventory these organizations')
    .action(async (options: { org?: string[] }) => {
      await discover(options.org)
    })
  group
    .command('login')
    .description('Authorize GitHub CLI in the browser')
    .action(() => {
      api().login()
    })
  group
    .command('status')
    .description('Print the current GitHub login')
    .action(async () => {
      output.write(await api().status())
    })
  group
    .command('orgs')
    .description('List accessible organization memberships')
    .action(async () => {
      output.write(lines(await api().organizations()))
    })
  group
    .command('repos')
    .description('List repositories available to the active account')
    .option('--org <owners...>', 'filter by organization or personal account')
    .action(async (options: { org?: string[] }) => {
      output.write(
        lines(
          await api().repositories(options.org ?? connection().organizations),
        ),
      )
    })
  limits(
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
  ).action(async (names: string[], options: ScanOptions) => {
    const config = connection()
    requireOneSource(names, options)
    const selected = scanConnection(config, options)
    const client = github(selected, paths(cli).settings.cache)
    const inventory = await scanInventory(options, client)
    const targets = scanTargets(inventory, names, config)
    await publishPortfolio(paths(cli), targets, options, {
      connection: selected,
      inventory,
      remote: client,
    })
  })
}
