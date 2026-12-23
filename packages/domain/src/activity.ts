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
  const end = Date.parse(generated)
  const day = 86_400_000
  let recent = 0,
    previous = 0,
    excluded = 0,
    latest = -Infinity
  for (const c of commits) {
    const stamp = Date.parse(c.committedAt ?? c.date)
    const age = (end - stamp) / day
    if (!Number.isFinite(age) || age < 0) {
      excluded++
      continue
    }
    latest = Math.max(latest, stamp)
    if (age < windowDays) recent++
    else if (age < 2 * windowDays) previous++
  }
  const known = Number.isFinite(latest)
  return {
    windowDays,
    limited,
    recent,
    previous,
    excluded,
    latestAt: known ? new Date(latest).toISOString() : null,
    daysSince: known ? Math.floor((end - latest) / day) : null,
  }
}
