/** @file Share GitHub request deadlines between independent CLI processes on the same computer. */

import type { DatabaseSync } from 'node:sqlite'
import type { CacheSettings } from '@commit-fit/domain'
import { fingerprint } from '../fingerprint.js'
import { exclusive, withDatabase } from './database.js'

/**
 * Read the published deadline of one quota key.
 * @param db - Open limits database.
 * @param key - Hashed host, channel and group.
 * @returns Stored deadline in epoch milliseconds, or zero when none exists.
 */
function storedDeadline(db: DatabaseSync, key: string) {
  const row = db.prepare('SELECT until_ms FROM deadlines WHERE key=?').get(key)
  return Number(row?.until_ms ?? 0)
}

/**
 * Sleep through one cooldown and charge it against the remaining wait budget.
 * @param delay - Milliseconds until the next attempt.
 * @param remaining - Unspent wait budget in milliseconds.
 * @param channel - Independent REST or Git budget.
 * @param wait - Delay implementation in milliseconds.
 * @returns The budget left after waiting.
 * @throws When the delay exceeds the remaining budget.
 */
async function waitWithin(
  delay: number,
  remaining: number,
  channel: string,
  wait: (ms: number) => Promise<void>,
) {
  if (delay > remaining)
    throw Error(
      'Shared GitHub ' + channel + ' cooldown exceeds the wait budget',
    )
  await wait(delay)
  return remaining - delay
}

/**
 * Coordinate starts and server-imposed cooldowns without holding a lock during network work.
 * @param settings - Shared local storage and quota namespace.
 * @param host - GitHub host.
 * @param channel - Independent REST or Git budget.
 * @returns Atomic deadline publication and request admission operations.
 */
export function quota(
  settings: CacheSettings,
  host: string,
  channel: 'rest' | 'git',
) {
  const key = fingerprint([host, channel, settings.quotaGroup])
  /**
   * Advance the deadline monotonically or admit one operation at the current time.
   * @param duration - Additional milliseconds to reserve.
   * @param cooldown - Whether the caller is publishing a remote limit.
   * @returns Milliseconds remaining before the caller may try again, or zero after admission.
   * @throws If the shared database cannot be updated.
   */
  async function reserve(duration: number, cooldown: boolean) {
    return withDatabase(settings, 'limits', (db) =>
      exclusive(db, () => {
        db.exec(
          'CREATE TABLE IF NOT EXISTS deadlines (key TEXT PRIMARY KEY, until_ms INTEGER NOT NULL)',
        )
        const now = Date.now()
        const current = storedDeadline(db, key)
        if (!cooldown && current > now) return current - now
        db.prepare('INSERT OR REPLACE INTO deadlines VALUES (?,?)').run(
          key,
          Math.max(current, now + duration),
        )
        return 0
      }),
    )
  }
  return {
    /**
     * Extend the host cooldown even when this invocation has no retries remaining.
     * @param ms - Required delay in milliseconds.
     * @returns Completion of the deadline write.
     * @throws When persistent coordination is unavailable.
     */
    defer: (ms: number) => reserve(ms, true),
    /**
     * Compete for a start slot, checking for extended limits after every wait.
     * @param interval - Minimum spacing between starts in milliseconds.
     * @param budget - Maximum total time to wait for this slot.
     * @param wait - Delay implementation in milliseconds.
     * @returns A promise resolving once this operation owns a slot.
     * @throws When the wait exceeds policy or coordination fails.
     */
    async enter(
      interval: number,
      budget: number,
      wait: (ms: number) => Promise<void>,
    ) {
      let remaining = budget
      let delay = await reserve(interval, false)
      while (delay) {
        remaining = await waitWithin(delay, remaining, channel, wait)
        delay = await reserve(interval, false)
      }
    },
  }
}

/**
 * Share a budget with other processes only when coordination is enabled.
 * @param settings - Optional shared scheduling policy.
 * @param host - GitHub host.
 * @param channel - Independent REST or Git budget.
 * @returns The shared quota, or undefined for an uncoordinated command.
 */
export function sharedQuota(
  settings: CacheSettings | undefined,
  host: string,
  channel: 'rest' | 'git',
) {
  return settings?.coordinate ? quota(settings, host, channel) : undefined
}
