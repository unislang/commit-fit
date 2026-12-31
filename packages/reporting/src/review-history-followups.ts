/** @file Link named function measurements to later changes on the tip's linear history. */

import type {
  ChangedFile,
  Commit,
  Complexity,
  FunctionComplexity,
} from '@commit-fit/domain'

type Change = { id: string; before: number; after: number }
type Outcome = { id: string; after: number }
/** Subsequent measurements keyed by the earlier revision, path and name. */
export type Followups = Map<string, Outcome>

/**
 * Reject ordinal and anonymous identities that can shift when a callback is inserted.
 * @param symbol - Lexically qualified parser label.
 * @returns Whether a descriptive name is available for comparison.
 */
export function named(symbol: string) {
  return !symbol.includes('(') && !symbol.includes(' #')
}

/**
 * Check that a later change starts from the score a surviving function ended with.
 * @param fn - Function scores at the earlier revision.
 * @param change - Next recorded change of the same function.
 * @returns Whether the two measurements form one continuous series.
 */
function continues(fn: FunctionComplexity, change: Change) {
  return fn.after > 0 && change.before === fn.after
}

/**
 * Choose the result that a measurement leads to: a connected later change or its own score.
 * @param id - Revision that produced the measurement.
 * @param fn - Function scores at that revision.
 * @param change - Next recorded change of the same function, when one exists.
 * @returns The latest connected revision and score.
 */
function outcomeOf(
  id: string,
  fn: FunctionComplexity,
  change: Change | undefined,
): Outcome {
  if (change && continues(fn, change)) return change
  return { id, after: fn.after }
}

/**
 * Detect a surviving function whose connected later score is lower than this measurement.
 * @param fn - Function scores at the earlier revision.
 * @param outcome - Latest connected result.
 * @returns Whether a later decrease can be established.
 */
function reduced(fn: FunctionComplexity, outcome: Outcome) {
  return outcome.after > 0 && outcome.after < fn.after
}

/**
 * Carry the latest score backward through matching before and after values for one path.
 * @param id - Revision that produced the earlier result.
 * @param path - Repository-relative file name.
 * @param measured - Complexity changes for this source file.
 * @param next - Starting score and most recent outcome of each continuous series.
 * @param later - Index of reductions to extend.
 * @returns The function measurements visible from the parent.
 */
function compareFile(
  id: string,
  path: string,
  measured: Complexity,
  next: Map<string, Change>,
  later: Followups,
) {
  for (const fn of measured.functions.filter((item) => named(item.name))) {
    const outcome = outcomeOf(id, fn, next.get(fn.name))
    if (reduced(fn, outcome))
      later.set(JSON.stringify([id, path, fn.name]), {
        id: outcome.id,
        after: outcome.after,
      })
    next.set(fn.name, {
      id: outcome.id,
      before: fn.before,
      after: outcome.after,
    })
  }
  return next
}

/**
 * Advance a shared cursor to the next revision with the requested identifier.
 * @param older - Cursor over progressively older revisions, consumed as it advances.
 * @param id - Parent to locate, absent at a root.
 * @returns The matching revision, or nothing once the cursor is exhausted.
 */
function seek(older: Iterator<Commit>, id: string | undefined) {
  for (let step = older.next(); !step.done; step = older.next())
    if (step.value.id === id) return step.value
  return undefined
}

/**
 * Follow first parents from the tip, stopping at a merge or a parent outside the scan.
 * @param commits - Analyzed revisions in parent-first order.
 * @returns Revisions on the tip's linear history, newest first.
 */
function tipChain(commits: readonly Commit[]) {
  const [tip, ...rest] = [...commits].reverse()
  const older = rest.values()
  const chain: Commit[] = []
  let current = tip
  while (current && current.parents.length < 2) {
    chain.push(current)
    current = seek(older, current.parents[0])
  }
  return chain
}

/**
 * Extend one path's series with a revision, breaking continuity when the file was not measured.
 * @param id - Revision that changed the file.
 * @param file - Changed file with optional complexity measurements.
 * @param paths - Continuous series per path.
 * @param later - Index of reductions to extend.
 */
function trackFile(
  id: string,
  file: ChangedFile,
  paths: Map<string, Map<string, Change>>,
  later: Followups,
) {
  if (!file.complexity) {
    paths.delete(file.path)
    return
  }
  const next = paths.get(file.path) ?? new Map<string, Change>()
  paths.set(file.path, compareFile(id, file.path, file.complexity, next, later))
}

/**
 * Index the latest connected change in a named function on the tip's linear history.
 * Stop at a merge or missing parent. A skipped file or removal breaks continuity.
 * @param commits - Analyzed revisions in parent-first order.
 * @returns Subsequent measurements keyed by the earlier revision, path and name.
 */
export function followups(commits: readonly Commit[]) {
  const paths = new Map<string, Map<string, Change>>()
  const later: Followups = new Map()
  for (const revision of tipChain(commits))
    for (const file of revision.files)
      trackFile(revision.id, file, paths, later)
  return later
}
