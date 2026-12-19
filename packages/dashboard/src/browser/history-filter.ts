/** @file Scan a selection in cancellable batches without publishing partial totals. */

import type { Commit } from '@commit-fit/domain'

/**
 * Preserve the report order and yield to the browser during large searches.
 * @param rows - Immutable candidate history.
 * @param include - Predicate for a captured set of filters.
 * @param publish - Receive the selection once, after scanning its last candidate.
 * @returns Cancellation function for the pending work, if any.
 */
export function filterHistory(
  rows: readonly Commit[],
  include: (row: Commit) => boolean,
  publish: (matches: Commit[]) => void,
) {
  const matches: Commit[] = []
  const iterator = rows.values()
  let timer: number | undefined
  /**
   * Limit a turn by both elapsed time and record count. Checking in small
   * groups avoids a clock read for every cheap predicate.
   */
  function batch() {
    const deadline = performance.now() + 8
    for (let count = 1; count <= 2048; count++) {
      const next = iterator.next()
      if (next.done) {
        publish(matches)
        return
      }
      if (include(next.value)) matches.push(next.value)
      if (count % 64 === 0 && performance.now() >= deadline) break
    }
    timer = window.setTimeout(batch, 0)
  }
  batch()
  return () => {
    window.clearTimeout(timer)
  }
}
