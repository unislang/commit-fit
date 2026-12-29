/** @file Scan repositories sequentially while retaining per-repository failures and prior reports. */

import { portfolioEntry } from '@commit-fit/reporting'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { dashboard } from '@commit-fit/dashboard'
import {
  repositoryName,
  type GithubInventory,
  type GithubRepository,
  type GitHubSettings,
  type IssueStage,
  type Portfolio,
  type PortfolioIssue,
  type SkippedRepository,
  type Settings,
} from '@commit-fit/domain'
import { github } from './github.js'
import { fingerprint } from './fingerprint.js'
import { previousSnapshot, type HistoryStore } from './health-snapshot.js'
import { logger, LogLevel } from './logger.js'
import { output } from './output.js'
import { runScan } from './repository-scan.js'
import { saveBundle } from './report-store.js'

/** One local repository path or an entry in a trusted GitHub inventory. */
export interface ScanTarget {
  name: string
  path?: string
  entry?: GithubRepository
}
/** Per-run scan overrides shared across all selected repositories. */
export interface PortfolioOptions {
  limit?: number
  provider?: string
  failOnHealth?: string
}

type Discovery = {
  connection: GitHubSettings
  inventory?: GithubInventory | undefined
  remote?: ReturnType<typeof github>
}

/**
 * Explain why a repository should be omitted under the current discovery policy.
 * @param entry - Repository metadata, if available.
 * @param connection - Host settings controlling archived repositories and forks.
 * @returns The first exclusion reason, or undefined to scan the target.
 */
function exclusion(
  entry: GithubRepository | undefined,
  connection: GitHubSettings | undefined,
) {
  if (!entry || !connection) return undefined
  if (entry.disabled) return 'disabled'
  if (entry.archived && !connection.includeArchived) return 'archived'
  return entry.fork && !connection.includeForks ? 'fork' : undefined
}

/**
 * Check account identity, discovery policy and unique target names before scanning.
 * @param settings - Workspace credentials and cache policy.
 * @param targets - Requested repositories.
 * @param discovery - Optional discovery and session details.
 * @returns Validated host session and inventory.
 * @throws For invalid names, an empty selection or account mismatch.
 */
async function validateTargets(
  settings: Settings,
  targets: ScanTarget[],
  discovery?: Discovery,
) {
  const {
    connection,
    inventory,
    remote = connection ? github(connection, settings.cache) : undefined,
  } = discovery ?? {}
  const account = await remote?.status()
  if (
    inventory &&
    (inventory.hostname !== connection?.hostname ||
      inventory.account !== account)
  )
    throw Error('Inventory belongs to a different host or account')
  if (!inventory && !targets.length)
    throw Error('Specify owner/repository names or set github.repositories')
  const names = targets.map((t) => repositoryName.parse(t.name).toLowerCase())
  if (new Set(names).size !== names.length)
    throw Error('Duplicate owner/repository in portfolio')
  return { connection, inventory, account, remote }
}

/**
 * Allocate an isolated destination while retaining stable checkpoint identity.
 * @param base - Portfolio output directory.
 * @param target - Local path or remote repository.
 * @param connection - Host policy for remote runs.
 * @param account - Authenticated identity, when available.
 * @returns The per-attempt path, key and checkpoint metadata.
 */
function targetStorage(
  base: string,
  target: ScanTarget,
  connection: GitHubSettings | undefined,
  account: string | undefined,
) {
  const { entry } = target
  // Write each attempt to its own directory. Only a successful report advances the checkpoint.
  const key = randomUUID().replaceAll('-', '')
  const identity = fingerprint([
    connection?.hostname,
    account,
    entry?.ownerId,
    entry?.id ?? target.name.toLowerCase(),
    target.path,
  ])
  const history = {
    identity,
    directory: resolve(base, 'health-state'),
    key,
    branch: entry?.branch,
  }
  const folder = resolve(base, 'repositories', key)
  return { key, identity, folder, history }
}

/**
 * Publish one index with separate records for completed, skipped and failed scans.
 * @param workspace - Workspace settings and output directory.
 * @param targets - Local or remote selections.
 * @param options - Shared scan overrides.
 * @param discovery - Host policy, optional saved inventory and shared GitHub session.
 * @returns The published portfolio including per-target failures. Failures or inventory gaps set process.exitCode to 1.
 * @throws If targets conflict, the account changes or publication fails.
 */
export async function publishPortfolio(
  workspace: { settings: Settings; out: string },
  targets: ScanTarget[],
  options: PortfolioOptions,
  discovery?: Discovery,
) {
  const { settings, out } = workspace
  const { connection, inventory, account, remote } = await validateTargets(
    settings,
    targets,
    discovery,
  )
  const failures: PortfolioIssue[] = []
  const skipped: SkippedRepository[] = []
  const portfolio: Portfolio = {
    schemaVersion: 2,
    generated: new Date().toISOString(),
    inventoryDate: inventory?.generated,
    gaps: inventory?.gaps,
    failures,
    skipped,
    repositories: [],
  }
  const base = resolve(out, 'portfolio')
  for (const target of targets) {
    const { entry } = target
    const slash = target.name.indexOf('/')
    const label = {
      owner: target.name.slice(0, slash),
      name: target.name.slice(slash + 1),
    }
    const reason = exclusion(entry, connection)
    if (reason) {
      skipped.push({ ...label, reason })
      continue
    }
    const { key, identity, folder, history } = targetStorage(
      base,
      target,
      connection,
      account,
    )
    let stage: IssueStage = 'identity'
    try {
      if (entry) await remote?.verify(entry)
      stage = 'metadata'
      const metadata = await remote?.metadata(target.name)
      /**
       * Run the standard pipeline against the selected local repository.
       * @param path - Local clone or worktree path.
       * @returns Completed repository report.
       * @throws If the scan or publication fails.
       */
      const scan = (path: string) => {
        stage = 'analysis'
        return runScan(path, folder, settings, options, {
          member: target.name,
          metadata,
          history,
        })
      }
      stage = 'clone'
      const report = remote
        ? await remote.withClone(
            settings.git.executable,
            target.name,
            scan,
            entry?.branch,
            identity,
          )
        : await scan(String(target.path))
      portfolio.repositories.push(portfolioEntry(report, label, key, entry))
    } catch {
      const issue: PortfolioIssue = { ...label, stage }
      attachPrevious(issue, history, base)
      failures.push(issue)
      logger.log(
        LogLevel.Error,
        `${target.name} failed during ${stage}. See the portfolio for coverage.`,
        { command: 'portfolio', stage },
      )
    }
  }
  saveBundle(base, {
    'portfolio.json': JSON.stringify(portfolio, null, 2),
    'index.html': dashboard(portfolio),
  })
  output.write(resolve(base, 'index.html'))
  if (failures.length || inventory?.gaps.length) process.exitCode = 1
  return portfolio
}
/**
 * Retain the prior successful link on a failed attempt only while its report exists.
 * @param issue - Failure entry owned by this portfolio.
 * @param history - Per-repository checkpoint.
 * @param base - Root of the published portfolio.
 */
function attachPrevious(
  issue: PortfolioIssue,
  history: HistoryStore,
  base: string,
) {
  const prior = previousSnapshot(history)
  if (
    prior?.key &&
    existsSync(resolve(base, 'repositories', prior.key, 'index.html'))
  ) {
    issue.previous = {
      key: prior.key,
      generated: prior.generated,
      head: prior.head,
    }
  }
}
