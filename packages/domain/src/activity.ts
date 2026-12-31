/** @file Measure repository recency against a fixed report generation time. */

import { z } from 'zod'
import { defaults } from './settings.js'
type RevisionTime = Readonly<{ date: string; committedAt?: string | undefined }>

const count = z.int().nonnegative()
export const activitySchema = z.strictObject({
  windowDays: z.int().positive(),
  latestAt: z.string().nullable(),
  daysSince: count.nullable(),
  recent: count,
  previous: count,
  excluded: count,
  limited: z.boolean(),
})

type Reading = Readonly<{ stamp: number; age: number }>
const day = 86_400_000

/**
 * Measure a revision's age in days from its committer time when recorded.
 * @param c - Scanned revision.
 * @param end - Report time in epoch milliseconds.
 * @returns Parsed timestamp and elapsed days, NaN for unreadable dates.
 */
function read(c: RevisionTime, end: number): Reading {
  const stamp = Date.parse(c.committedAt ?? c.date)
  return { stamp, age: (end - stamp) / day }
}
/**
 * Accept readings with a valid timestamp that is not after the report.
 * @param reading - Timestamp and age of one revision.
 * @returns Whether the revision can be placed in a window.
 */
function isDated(reading: Reading) {
  return Number.isFinite(reading.age) && reading.age >= 0
}
/**
 * Count readings inside a half-open age interval.
 * @param dated - Readings with valid ages.
 * @param from - Inclusive minimum age in days.
 * @param to - Exclusive maximum age in days.
 * @returns Number of revisions in the interval.
 */
function countWithin(dated: readonly Reading[], from: number, to: number) {
  return dated.filter((r) => r.age >= from && r.age < to).length
}
/**
 * Report the newest valid revision without assuming traversal order.
 * @param dated - Readings with valid ages.
 * @param end - Report time in epoch milliseconds.
 * @returns Latest timestamp and whole days since it, or nulls without one.
 */
function recency(dated: readonly Reading[], end: number) {
  const latest = dated.reduce((max, r) => Math.max(max, r.stamp), -Infinity)
  if (!Number.isFinite(latest)) return { latestAt: null, daysSince: null }
  return {
    latestAt: new Date(latest).toISOString(),
    daysSince: Math.floor((end - latest) / day),
  }
}
/**
 * Count adjacent windows and excluded timestamps, then add recency.
 * @param commits - Scanned revisions.
 * @param end - Report time in epoch milliseconds.
 * @param windowDays - Window length in days.
 * @returns Window counts, excluded total and recency.
 */
function measure(
  commits: readonly RevisionTime[],
  end: number,
  windowDays: number,
) {
  const dated = commits.map((c) => read(c, end)).filter(isDated)
  return {
    recent: countWithin(dated, 0, windowDays),
    previous: countWithin(dated, windowDays, 2 * windowDays),
    excluded: commits.length - dated.length,
    ...recency(dated, end),
  }
}
// Use elapsed time, not local calendar dates, and never assume traversal order.
/**
 * Compare adjacent activity windows using valid Git timestamps.
 * @param commits - Scanned revisions.
 * @param generated - Report timestamp.
 * @param windowDays - Window length in days.
 * @param limited - Whether history was sampled.
 * @returns Recency, window counts and excluded timestamp totals.
 */
export function summarizeActivity(
  commits: readonly RevisionTime[],
  generated: string,
  windowDays = defaults.analysis.activityDays,
  limited = false,
): z.infer<typeof activitySchema> {
  return {
    windowDays,
    limited,
    ...measure(commits, Date.parse(generated), windowDays),
  }
}
