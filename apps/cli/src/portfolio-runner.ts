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
  return policyExclusion(entry, connection)
}

/**
 * Apply the discovery policy to known repository metadata.
 * @param entry - Repository metadata.
 * @param connection - Host settings controlling archived repositories and forks.
 * @returns The first exclusion reason, or undefined to scan the target.
 */
function policyExclusion(entry: GithubRepository, connection: GitHubSettings) {
  const reasons = [
    ['disabled', entry.disabled],
    ['archived', entry.archived && !connection.includeArchived],
    ['fork', entry.fork && !connection.includeForks],
  ] as const
  return reasons.filter(([, applies]) => applies).map(([reason]) => reason)[0]
}

/**
 * Reuse the caller's GitHub session or open one for the discovery connection.
 * @param settings - Workspace credentials and cache policy.
 * @param discovery - Optional discovery and session details.
 * @returns Host policy, inventory and session, all absent for local portfolios.
 */
function openSession(settings: Settings, discovery?: Discovery) {
  if (!discovery)
    return { connection: undefined, inventory: undefined, remote: undefined }
  const { connection, inventory } = discovery
  const remote = discovery.remote ?? github(connection, settings.cache)
  return { connection, inventory, remote }
}

/**
 * Reject an inventory that another host or account produced.
 * @param inventory - Saved discovery, if one was selected.
 * @param hostname - Host of the current connection.
 * @param account - Authenticated identity, when available.
 * @throws If the inventory does not belong to this session.
 */
function requireOwnInventory(
  inventory: GithubInventory | undefined,
  hostname: string | undefined,
  account: string | undefined,
) {
  if (inventory && !belongsTo(inventory, hostname, account))
    throw Error('Inventory belongs to a different host or account')
}

/**
 * Match an inventory against the host and account of the current session.
 * @param inventory - Saved discovery.
 * @param hostname - Host of the current connection.
 * @param account - Authenticated identity, when available.
 * @returns Whether both the host and the account are the same.
 */
function belongsTo(
  inventory: GithubInventory,
  hostname: string | undefined,
  account: string | undefined,
) {
  return inventory.hostname === hostname && inventory.account === account
}

/**
 * Require valid repository names that differ beyond letter case.
 * @param targets - Requested repositories.
 * @throws For invalid names or duplicates.
 */
function requireUnique(targets: ScanTarget[]) {
  const names = targets.map((t) => repositoryName.parse(t.name).toLowerCase())
  if (new Set(names).size !== names.length)
    throw Error('Duplicate owner/repository in portfolio')
}

/**
 * Require at least one repository with a unique, valid name.
 * @param targets - Requested repositories.
 * @param inventory - Saved discovery, which may legitimately be empty.
 * @throws For an empty selection, invalid names or duplicates.
 */
function requireSelection(
  targets: ScanTarget[],
  inventory: GithubInventory | undefined,
) {
  if (!inventory && !targets.length)
    throw Error('Specify owner/repository names or set github.repositories')
  requireUnique(targets)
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
  const { connection, inventory, remote } = openSession(settings, discovery)
  const account = await remote?.status()
  requireOwnInventory(inventory, connection?.hostname, account)
  requireSelection(targets, inventory)
  return { connection, inventory, account, remote }
}

/**
 * Derive a checkpoint identity that survives renames of a discovered repository.
 * @param target - Local path or remote repository.
 * @param hostname - Host for remote runs.
 * @param account - Authenticated identity, when available.
 * @returns Stable fingerprint of the repository within this account.
 */
function repositoryIdentity(
  target: ScanTarget,
  hostname: string | undefined,
  account: string | undefined,
) {
  const { ownerId, id } = target.entry ?? {}
  return fingerprint([
    hostname,
    account,
    ownerId,
    id ?? target.name.toLowerCase(),
    target.path,
  ])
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
  // Write each attempt to its own directory. Only a successful report advances the checkpoint.
  const key = randomUUID().replaceAll('-', '')
  const identity = repositoryIdentity(target, connection?.hostname, account)
  const history = {
    identity,
    directory: resolve(base, 'health-state'),
    key,
    branch: target.entry?.branch,
  }
  const folder = resolve(base, 'repositories', key)
  return { key, identity, folder, history }
}

/** Session, policy and destination shared by every target of one portfolio run. */
type Run = Awaited<ReturnType<typeof validateTargets>> & {
  settings: Settings
  options: PortfolioOptions
  base: string
}
/** The portfolio being assembled with direct access to its outcome lists. */
type Ledger = ReturnType<typeof openLedger>
/** Last stage a target reached, read when its scan fails. */
type Progress = { stage: IssueStage }

/**
 * Start an empty portfolio that carries the inventory's date and gaps.
 * @param inventory - Saved discovery, if one was selected.
 * @returns The portfolio with its failure and skip lists.
 */
function openLedger(inventory: GithubInventory | undefined) {
  const failures: PortfolioIssue[] = []
  const skipped: SkippedRepository[] = []
  const { generated: inventoryDate, gaps } = inventory ?? {}
  const portfolio: Portfolio = {
    schemaVersion: 2,
    generated: new Date().toISOString(),
    inventoryDate,
    gaps,
    failures,
    skipped,
    repositories: [],
  }
  return { portfolio, failures, skipped }
}

/**
 * Decide whether the portfolio lacks a repository it should cover.
 * @param ledger - Assembled portfolio and its failures.
 * @returns Whether a scan failed or an organization could not be listed.
 */
function incomplete(ledger: Ledger) {
  return Boolean(ledger.failures.length || ledger.portfolio.gaps?.length)
}

/**
 * Split a repository slug into the parts shown in the portfolio.
 * @param slug - Owner and repository separated by a slash.
 * @returns Owner and repository name.
 */
function repositoryLabel(slug: string) {
  const slash = slug.indexOf('/')
  return { owner: slug.slice(0, slash), name: slug.slice(slash + 1) }
}

/**
 * Confirm that a discovered repository still matches its inventory entry.
 * @param remote - GitHub session, absent for local portfolios.
 * @param entry - Previously discovered repository, if any.
 * @returns A promise resolving when the identity matches or needs no check.
 * @throws If lookup fails or the selection has changed.
 */
async function verifyIdentity(
  remote: ReturnType<typeof github> | undefined,
  entry: GithubRepository | undefined,
) {
  if (remote && entry) await remote.verify(entry)
}

/**
 * Verify, collect metadata, then scan one repository from a clone or a local path.
 * @param run - Session, policy and destination of this portfolio.
 * @param target - Local path or remote repository.
 * @param storage - Per-attempt path, key and checkpoint metadata.
 * @param progress - Stage tracker updated before each step.
 * @returns Completed repository report.
 * @throws If verification, metadata, cloning or the scan fails.
 */
async function scanTarget(
  run: Run,
  target: ScanTarget,
  storage: ReturnType<typeof targetStorage>,
  progress: Progress,
) {
  const { remote, settings } = run
  const { folder, history, identity } = storage
  await verifyIdentity(remote, target.entry)
  progress.stage = 'metadata'
  const metadata = await remote?.metadata(target.name)
  /**
   * Run the standard pipeline against the selected local repository.
   * @param path - Local clone or worktree path.
   * @returns Completed repository report.
   * @throws If the scan or publication fails.
   */
  const scan = (path: string) => {
    progress.stage = 'analysis'
    return runScan(path, folder, settings, run.options, {
      member: target.name,
      metadata,
      history,
    })
  }
  progress.stage = 'clone'
  if (!remote) return scan(String(target.path))
  const git = settings.git.executable
  return remote.withClone(git, target.name, scan, history.branch, identity)
}

/**
 * Record a failed target with the stage it reached and its last good report.
 * @param run - Destination of this portfolio.
 * @param target - Repository whose scan failed.
 * @param history - Per-repository checkpoint.
 * @param stage - Last stage the target reached.
 * @returns The failure entry for the portfolio.
 */
function recordFailure(
  run: Run,
  target: ScanTarget,
  history: HistoryStore,
  stage: IssueStage,
) {
  const issue: PortfolioIssue = { ...repositoryLabel(target.name), stage }
  attachPrevious(issue, history, run.base)
  logger.log(
    LogLevel.Error,
    `${target.name} failed during ${stage}. See the portfolio for coverage.`,
    { command: 'portfolio', stage },
  )
  return issue
}

/**
 * Skip, scan or fail one target and file the outcome in the portfolio.
 * @param run - Session, policy and destination of this portfolio.
 * @param target - Local path or remote repository.
 * @param ledger - Portfolio that receives the outcome.
 * @returns A promise resolving when the outcome is recorded.
 */
async function processTarget(run: Run, target: ScanTarget, ledger: Ledger) {
  const { entry } = target
  const label = repositoryLabel(target.name)
  const reason = exclusion(entry, run.connection)
  if (reason) {
    ledger.skipped.push({ ...label, reason })
    return
  }
  const storage = targetStorage(run.base, target, run.connection, run.account)
  const progress: Progress = { stage: 'identity' }
  try {
    const report = await scanTarget(run, target, storage, progress)
    ledger.portfolio.repositories.push(
      portfolioEntry(report, label, storage.key, entry),
    )
  } catch {
    ledger.failures.push(
      recordFailure(run, target, storage.history, progress.stage),
    )
  }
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
  const session = await validateTargets(settings, targets, discovery)
  const base = resolve(out, 'portfolio')
  const run: Run = { ...session, settings, options, base }
  const ledger = openLedger(session.inventory)
  for (const target of targets) await processTarget(run, target, ledger)
  const { portfolio } = ledger
  saveBundle(base, {
    'portfolio.json': JSON.stringify(portfolio, null, 2),
    'index.html': dashboard(portfolio),
  })
  output.write(resolve(base, 'index.html'))
  if (incomplete(ledger)) process.exitCode = 1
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
  if (!prior || !hasReport(base, prior.key)) return
  issue.previous = {
    key: prior.key,
    generated: prior.generated,
    head: prior.head,
  }
}
/**
 * Check that a keyed attempt still has its published report.
 * @param base - Root of the published portfolio.
 * @param key - Attempt key from a checkpoint, if recorded.
 * @returns Whether the key names an existing report.
 */
function hasReport(base: string, key: string | undefined): key is string {
  return !!key && existsSync(resolve(base, 'repositories', key, 'index.html'))
}
