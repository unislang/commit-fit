/** @file Compare health results only across compatible repository and policy identities. */

import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  snapshotSchema,
  type Report,
  type Snapshot,
  type HealthChange,
  type StatusChange,
} from '@commit-fit/domain'
import { logger, LogLevel } from './logger.js'
import { save } from './report-store.js'
/** Where to keep the last published health result for one repository and optional branch. */
export interface HistoryStore {
  directory: string
  identity: string
  key?: string
  branch?: string | undefined
}
/**
 * Read a validated checkpoint for this repository.
 * @param store - Checkpoint location and identity.
 * @returns Previous snapshot or undefined when unavailable or incompatible.
 */
export function previousSnapshot(store: HistoryStore) {
  const prior = readSnapshot(join(store.directory, `${store.identity}.json`))
  return prior?.identity === store.identity ? prior : undefined
}
/**
 * Parse a stored checkpoint, warning instead of failing when it is unusable.
 * @param file - Checkpoint path.
 * @returns The snapshot, or undefined when the file is missing or invalid.
 */
function readSnapshot(file: string) {
  if (!existsSync(file)) return undefined
  try {
    return snapshotSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    logger.log(
      LogLevel.Warn,
      'Previous health snapshot cannot be read. Skipping comparison.',
      { component: 'health-snapshot' },
    )
    return undefined
  }
}
/**
 * Stage an identity-bound comparison without changing the stored baseline.
 * @param store - Checkpoint location and identity.
 * @param policy - Policy fingerprint.
 * @param report - Report with completed checks.
 * @returns The optional change and a deferred writer.
 * @throws If the current snapshot fails validation.
 */
export function prepareSnapshot(
  store: HistoryStore,
  policy: string,
  report: Readonly<Report>,
) {
  const current = snapshotSchema.parse({
    schemaVersion: 1,
    key: store.key,
    identity: store.identity,
    generated: report.generated,
    head: report.head,
    policy,
    checks: report.health,
  })
  const prior = previousSnapshot(store)
  const change =
    prior && prior.policy === policy ? compare(prior, current) : undefined
  /**
   * Save the staged checkpoint after report publication.
   * @throws If the file cannot be written.
   */
  const publish = () => {
    save(
      store.directory,
      `${store.identity}.json`,
      JSON.stringify(current, null, 2),
    )
  }
  return { change, publish }
}
/**
 * Find status transitions for checks present in both snapshots.
 * @param prior - Compatible prior baseline.
 * @param current - Newly staged baseline.
 * @returns Previous revision and changed check statuses.
 */
function compare(prior: Snapshot, current: Snapshot): HealthChange {
  const status = new Map(prior.checks.map((check) => [check.id, check.status]))
  const changes = current.checks.flatMap((check): StatusChange[] => {
    const { id, title, status: to } = check
    const from = status.get(id)
    return from && from !== to ? [{ id, title, from, to }] : []
  })
  return { previousScan: prior.generated, previousHead: prior.head, changes }
}
