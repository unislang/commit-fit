/** @file Lease one private bare repository for a fresh remote fetch and a pinned analysis. */

import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { lstatSync } from 'node:fs'
import type { CacheSettings } from '@commit-fit/domain'
import { cacheRoot, exclusive, withDatabase } from './database.js'
import { fingerprint } from '../fingerprint.js'

/**
 * Name the remote ref to fetch, defaulting to the remote HEAD.
 * @param branch - Optional verified default branch.
 * @returns Source side of the scan refspec.
 * @throws If the branch could change the destination refspec.
 */
function sourceRef(branch: string | undefined) {
  if (!branch) return 'HEAD'
  if (/[:*\s]/.test(branch)) throw Error('Invalid cache branch')
  return 'refs/heads/' + branch
}

/**
 * Create the bare repository with a fixed initial branch.
 * @param git - Configured Git executable.
 * @param path - Private bare repository root.
 * @throws If Git cannot initialize the repository.
 */
function initialize(git: string, path: string) {
  const result = spawnSync(
    git,
    ['init', '--bare', '--quiet', '--initial-branch=scan', '--', path],
    { stdio: 'ignore', windowsHide: true },
  )
  if (result.status !== 0) throw Error('Cannot initialize managed clone')
}

/**
 * Reuse an existing clone directory or create it on first use.
 * @param git - Configured Git executable.
 * @param path - Private bare repository root.
 * @throws If the location is not a directory or Git initialization fails.
 */
function prepare(git: string, path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (!info) {
    initialize(git, path)
    return
  }
  if (!info.isDirectory()) throw Error('Unsafe managed clone location')
}

/**
 * Keep the requested branch as HEAD and synchronize changed and removed tags atomically.
 * @param path - Private bare repository root.
 * @param url - Validated credential-free GitHub HTTPS URL.
 * @param branch - Optional verified default branch, otherwise the remote HEAD.
 * @returns Git arguments for a mandatory refresh without changing a user checkout.
 * @throws If the branch could change the destination refspec.
 */
export function refreshArgs(path: string, url: string, branch?: string) {
  const source = sourceRef(branch)
  return [
    '-C',
    path,
    'fetch',
    '--quiet',
    '--atomic',
    '--no-recurse-submodules',
    '--prune',
    '--no-write-fetch-head',
    '--',
    url,
    '+' + source + ':refs/heads/scan',
    '+refs/tags/*:refs/tags/*',
  ]
}

/**
 * Serialize fetch and analysis of one account-scoped repository across CLI invocations.
 * @param cache - Private local storage policy.
 * @param git - Configured Git executable.
 * @param scope - Host, repository, branch and portfolio identity.
 * @param use - Operation that must complete a fresh fetch before reading any objects.
 * @returns The scan result after relinquishing this repository's lease.
 * @throws If the location is unsafe, Git initialization fails, the lease times out or scanning fails.
 */
export async function managedClone<T>(
  cache: CacheSettings,
  git: string,
  scope: readonly string[],
  use: (path: string) => Promise<T>,
) {
  const name = 'clone-' + fingerprint(scope)
  return withDatabase(cache, name, (db) =>
    exclusive(db, async () => {
      const path = join(cacheRoot(cache), name + '.git')
      prepare(git, path)
      return use(path)
    }),
  )
}
