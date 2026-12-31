/** @file Index when scanned revisions landed. */

import type { Commit } from '@commit-fit/domain'

/**
 * Map each revision to its commit time, falling back to the author date.
 * @param commits - Scanned revisions.
 * @returns Epoch milliseconds by commit ID, NaN for an invalid date.
 */
export function commitTimes(commits: readonly Commit[]) {
  return new Map(
    commits.map((c) => [c.id, Date.parse(c.committedAt ?? c.date)]),
  )
}
