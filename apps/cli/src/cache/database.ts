/** @file Own the lifecycle of local SQLite state and short cross-process transactions. */

import { mkdirSync, lstatSync } from 'node:fs'
import { resolve, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { CacheSettings } from '@commit-fit/domain'

/**
 * Create a private workspace beneath the trusted cache root.
 * @param settings - Operator-selected local cache policy.
 * @returns Absolute path of the versioned storage directory.
 * @throws If the directory is inaccessible or redirected through a symlink.
 */
export function cacheRoot(settings: CacheSettings) {
  const root = resolve(settings.directory, 'v1')
  mkdirSync(root, { recursive: true, mode: 0o700 })
  if (!lstatSync(root).isDirectory())
    throw Error('Expected a local cache directory')
  return root
}

/**
 * Detect a database file that was replaced by a symbolic link.
 * @param path - Candidate database location.
 * @returns Whether an existing entry is a link.
 */
function linked(path: string) {
  return lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()
}

/**
 * Resolve the file of a named database inside the cache root.
 * @param settings - Cache location.
 * @param name - Internal database name without path components.
 * @returns Absolute database path.
 * @throws For invalid names or unsafe paths.
 */
function databasePath(settings: CacheSettings, name: string) {
  if (!/^[a-z0-9-]+$/.test(name)) throw Error('Invalid cache database name')
  const path = join(cacheRoot(settings), name + '.sqlite')
  if (linked(path)) throw Error('Unsafe cache link')
  return path
}

/**
 * Open a local database for one operation and release resources on all exits.
 * @param settings - Cache location and maximum lock wait.
 * @param name - Internal database name without path components.
 * @param use - Consumer that owns the connection for the duration of its work.
 * @returns The operation result after closing the handle.
 * @throws For invalid names, unsafe paths, SQLite failures or consumer errors.
 */
export async function withDatabase<T>(
  settings: CacheSettings,
  name: string,
  use: (db: DatabaseSync) => T | Promise<T>,
) {
  const path = databasePath(settings, name)
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA busy_timeout=' + String(settings.lockTimeoutMs))
    return await use(db)
  } finally {
    db.close()
  }
}

/**
 * Serialize writers with a SQLite transaction scoped to a dedicated connection.
 * @param db - Open connection owned by this operation.
 * @param work - Action that must run under an exclusive writer reservation.
 * @returns The action result after commit.
 * @throws If the lock times out, the action fails or the transaction cannot commit.
 */
export async function exclusive<T>(
  db: DatabaseSync,
  work: () => T | Promise<T>,
) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = await work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
