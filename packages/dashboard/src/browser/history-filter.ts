/** @file Scan a selection in cancellable batches without publishing partial totals. */

import type { Commit } from '@commit-fit/domain'

type Scan = {
  iterator: Iterator<Commit, unknown>
  include: (row: Commit) => boolean
  matches: Commit[]
}

/**
 * Test the next candidate and keep it when it matches.
 * @param scan - Pending candidates, predicate and collected matches.
 * @returns Whether the history is exhausted.
 */
function step(scan: Scan) {
  const next = scan.iterator.next()
  if (next.done) return true
  if (scan.include(next.value)) scan.matches.push(next.value)
  return false
}

/**
 * Test a small group so the clock is not read for every cheap predicate.
 * @param scan - Pending candidates, predicate and collected matches.
 * @returns Whether the history is exhausted.
 */
function group(scan: Scan) {
  for (let count = 0; count < 64; count++) if (step(scan)) return true
  return false
}

/**
 * Limit a turn by both record count and elapsed time.
 * @param groups - Groups already tested in this turn.
 * @param deadline - Time at which the turn must yield.
 * @returns Whether another group may be tested.
 */
function within(groups: number, deadline: number) {
  return groups < 32 && performance.now() < deadline
}

/**
 * Test candidates until the turn's budget or the history is exhausted.
 * @param scan - Pending candidates, predicate and collected matches.
 * @returns Whether the history is exhausted.
 */
function turn(scan: Scan) {
  const deadline = performance.now() + 8
  let done = group(scan)
  for (let groups = 1; !done && within(groups, deadline); groups++)
    done = group(scan)
  return done
}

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
  const scan: Scan = { iterator: rows.values(), include, matches: [] }
  let timer: number | undefined
  /**
   * Publish a finished scan or continue it after yielding to the browser.
   */
  function batch() {
    if (turn(scan)) publish(scan.matches)
    else timer = window.setTimeout(batch, 0)
  }
  batch()
  return () => {
    window.clearTimeout(timer)
  }
}
