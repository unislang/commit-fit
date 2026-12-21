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
    const data = manifest.parse(
      JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')),
    )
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
    if (inventory.gaps.length) {
      logger.log(
        LogLevel.Error,
        row('Unable to list organizations', inventory.gaps.join(', ')),
        { command: 'github' },
      )
      process.exitCode = 1
    }
    return inventory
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
  ).action(
    async (
      names: string[],
      options: Options & {
        sbom?: boolean
        compareSecrets?: boolean
        org?: string[]
        inventory?: string
        includeForks?: boolean
        includeArchived?: boolean
      },
    ) => {
      const config = connection()
      if (
        [names.length, options.inventory, options.org].filter(Boolean).length >
        1
      )
        throw Error('Choose one source of repositories')
      const selected = {
        ...config,
        includeArchived: options.includeArchived ?? config.includeArchived,
        includeForks: options.includeForks ?? config.includeForks,
        compareSecrets: options.compareSecrets ?? config.compareSecrets,
        sbom: options.sbom ?? config.sbom,
      }
      const client = github(selected, paths(cli).settings.cache)
      const inventory = options.org
        ? await discover(options.org, client)
        : options.inventory
          ? githubInventorySchema.parse(
              JSON.parse(
                readFileSync(options.inventory, 'utf8').replace(/^\uFEFF/, ''),
              ),
            )
          : undefined
      const targets = inventory
        ? inventory.repositories.map((entry) => ({ name: entry.name, entry }))
        : (names.length ? names : config.repositories).map((name) => ({ name }))
      await publishPortfolio(paths(cli), targets, options, {
        connection: selected,
        inventory,
        remote: client,
      })
    },
  )
}
