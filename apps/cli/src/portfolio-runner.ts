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
  type Portfolio,
  type PortfolioIssue,
  type Settings,
} from '@commit-fit/domain'
import { github } from './github.js'
import { fingerprint } from './fingerprint.js'
import { previousSnapshot } from './health-snapshot.js'
import { runScan } from './repository-scan.js'
import { saveBundle } from './report-store.js'

export interface ScanTarget {
  name: string
  path?: string
  entry?: GithubRepository
}
export interface PortfolioOptions {
  limit?: number
  provider?: string
  failOnHealth?: string
}

/**
 * Publish one index with separate records for completed, skipped and failed scans.
 * @param workspace - Workspace settings and output directory.
 * @param targets - Local or remote selections.
 * @param options - Shared scan overrides.
 * @param connection - Optional GitHub host policy.
 * @param inventory - Saved discovery context.
 * @param remote - Session shared with discovery.
 * @returns The portfolio written to disk.
 * @throws If targets conflict, the account changes or publication fails.
 */
export async function publishPortfolio(
  workspace: { settings: Settings; out: string },
  targets: ScanTarget[],
  options: PortfolioOptions,
  connection?: Settings['github'],
  inventory?: GithubInventory,
  remote = connection
    ? github(connection, workspace.settings.cache)
    : undefined,
) {
  const { settings, out } = workspace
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
  const failures: PortfolioIssue[] = []
  const skipped: NonNullable<Portfolio['skipped']> = []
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
    if (entry && connection) {
      const reason = entry.disabled
        ? 'disabled'
        : entry.archived && !connection.includeArchived
          ? 'archived'
          : entry.fork && !connection.includeForks
            ? 'fork'
            : undefined
      if (reason) {
        skipped.push({ ...label, reason })
        continue
      }
    }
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
    let stage: PortfolioIssue['stage'] = 'identity'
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
        return runScan(
          path,
          folder,
          settings,
          options,
          target.name,
          metadata,
          history,
        )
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
      failures.push(issue)
      console.error(
        target.name +
          ' failed during ' +
          stage +
          '. See the portfolio for coverage.',
      )
    }
  }
  saveBundle(base, {
    'portfolio.json': JSON.stringify(portfolio, null, 2),
    'index.html': dashboard(portfolio),
  })
  console.log(resolve(base, 'index.html'))
  if (failures.length || inventory?.gaps.length) process.exitCode = 1
  return portfolio
}
