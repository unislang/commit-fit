/** @file Detect dispersed changes, frequently co-edited files and concentrated churn. */

import { locatedPaths } from './file-scope.js'
import type { ChangedFile, Commit, Reporting } from '@commit-fit/domain'

// Relative dispersion of changed lines, independent of the absolute diff size.
/**
 * Measure how changed lines are distributed across files.
 * @param commit - One analyzed commit.
 * @returns Nonempty file count, Shannon entropy in bits and normalized share.
 */
export function entropy(commit: Commit) {
  const weights = commit.files
    .map((f) => f.added + f.deleted)
    .filter((n) => n > 0)
  const total = weights.reduce((a, b) => a + b, 0)
  const bits = weights.reduce(
    (sum, n) => sum - (n / total) * Math.log2(n / total),
    0,
  )
  return {
    files: weights.length,
    bits,
    share: weights.length > 1 ? bits / Math.log2(weights.length) : 0,
  }
}
/**
 * Rank commit dispersion without building the path or coupling indexes.
 * @param commits - Selected revisions.
 * @param policy - Analysis thresholds.
 * @returns commit dispersion without building the path or coupling indexes.
 */
export function dispersion(commits: Commit[], policy: Reporting) {
  return commits
    .map((c) => ({ id: c.id, title: c.title, ...entropy(c) }))
    .filter(
      (measure) =>
        measure.files >= policy.entropyFiles &&
        measure.share >= policy.entropyShare,
    )
    .sort((a, b) => b.bits - a.bits)
}

type FileHistory = {
  ids: string[]
  authors: Map<string, string>
  peak: number | null
  churn: number
  flags: number
  associatedOnly: number
}

/**
 * Append a value to the list stored under a key, creating the list on first use.
 * @param lists - Lists indexed by key.
 * @param key - Entry to extend.
 * @param value - Item to append.
 */
function append<T>(lists: Map<string, T[]>, key: string, value: T) {
  const list = lists.get(key) ?? []
  list.push(value)
  lists.set(key, list)
}

/**
 * Find the accumulated history of a path, starting an empty one on first sight.
 * @param files - Histories indexed by path.
 * @param path - Repository-relative file name.
 * @returns Mutable history registered for the path.
 */
function historyOf(files: Map<string, FileHistory>, path: string) {
  const file = files.get(path) ?? {
    ids: [],
    authors: new Map<string, string>(),
    peak: null,
    churn: 0,
    flags: 0,
    associatedOnly: 0,
  }
  files.set(path, file)
  return file
}

/**
 * Raise a file's observed peak to the highest function score measured in one change.
 * @param peak - Highest score seen so far, null before any measurement.
 * @param changed - Changed file with optional complexity measurements.
 * @returns Updated peak, unchanged without measured functions.
 */
function peakAfter(peak: number | null, changed: ChangedFile) {
  const functions = changed.complexity?.functions ?? []
  return functions.reduce<number | null>(
    (max, fn) => Math.max(max ?? 0, fn.after),
    peak,
  )
}

/**
 * Add one change of a file to its history.
 * @param file - Accumulated history of the path.
 * @param c - Revision that changed the file.
 * @param changed - The file as changed by the revision.
 * @param direct - Whether a finding of the revision names this path.
 */
function record(
  file: FileHistory,
  c: Commit,
  changed: ChangedFile,
  direct: boolean,
) {
  file.ids.push(c.id)
  file.authors.set(c.author, c.name)
  file.churn += changed.added + changed.deleted
  if (direct) file.flags++
  else if (c.findings.length) file.associatedOnly++
  file.peak = peakAfter(file.peak, changed)
}

/**
 * Collect file history with churn, ownership and observed peak complexity.
 * @param commits - Selected revisions.
 * @param policy - Analysis thresholds.
 * @returns file history with churn, ownership and observed peak complexity.
 */
export function inventory(commits: Commit[], policy: Reporting) {
  const files = new Map<string, FileHistory>()
  for (const c of commits) {
    const direct = locatedPaths(c)
    for (const f of c.files)
      record(historyOf(files, f.path), c, f, direct.has(f.path))
  }
  return [...files]
    .map(([path, file]) => ({
      path,
      ...file,
      authors: [...file.authors.values()],
      frequent: file.ids.length >= policy.frequentChanges,
      complex: file.peak !== null && file.peak >= policy.functionComplexity,
    }))
    .sort((a, b) => b.ids.length - a.ids.length || b.churn - a.churn)
}
type PairIndex = {
  index: Map<string, Commit[]>
  skipped: number
  budgetSkipped: number
  remaining: number
}

/**
 * List a revision under every path it changed.
 * @param index - Path postings to extend.
 * @param c - Admitted revision.
 */
function post(index: Map<string, Commit[]>, c: Commit) {
  for (const file of c.files) append(index, file.path, c)
}

/**
 * Post one multi-file revision to the index unless it exceeds the file cap or the pair budget.
 * @param c - Revision touching at least two files.
 * @param state - Postings, omission counts and remaining pair budget.
 * @param maxFiles - Largest revision considered for co-change.
 */
function admit(c: Commit, state: PairIndex, maxFiles: number) {
  const count = c.files.length
  if (count > maxFiles) {
    state.skipped++
    return
  }
  const pairs = (count * (count - 1)) / 2
  if (pairs > state.remaining) {
    state.remaining = 0
    state.budgetSkipped++
    return
  }
  state.remaining -= pairs
  post(state.index, c)
}

/**
 * Index whole revisions newest first. Count a pair once per revision against the budget
 * and omit the remaining older batches when the next one cannot fit.
 * @param commits - Parent-first selected history.
 * @param policy - Per-commit and total work limits.
 * @returns Path postings and separate counts for each kind of omission.
 */
function pairIndex(commits: Commit[], policy: Reporting) {
  const state: PairIndex = {
    index: new Map(),
    skipped: 0,
    budgetSkipped: 0,
    remaining: policy.cochangePairBudget,
  }
  for (const c of [...commits].reverse())
    if (c.files.length > 1) admit(c, state, policy.cochangeMaxFiles)
  const { index, skipped, budgetSkipped } = state
  return { index, skipped, budgetSkipped }
}

/**
 * Collect later-sorting neighbors once per path pair in reverse history order.
 * @param index - File postings in reverse report order.
 * @param source - First path in each pair.
 * @param rows - Changes that touched the source.
 * @param minimum - Minimum frequency required for a neighbor.
 * @returns Map of eligible neighboring paths to their shared commits.
 */
function sharedRevisions(
  index: ReadonlyMap<string, Commit[]>,
  source: string,
  rows: Commit[],
  minimum: number,
) {
  const peers = new Map<string, string[]>()
  /**
   * Accept a later-sorting path that was touched often enough to qualify.
   * @param file - Candidate neighbor.
   * @returns Whether the path can form a qualifying pair with the source.
   */
  const eligible = (file: ChangedFile) =>
    file.path > source && (index.get(file.path) ?? []).length >= minimum
  for (const c of rows)
    for (const file of c.files.filter(eligible)) append(peers, file.path, c.id)
  return peers
}

/**
 * Keep the peers of one source that were co-edited often enough.
 * @param a - Source path.
 * @param peers - Shared revisions per neighboring path, newest first.
 * @param minimum - Required count of simultaneous touches.
 * @returns Qualifying edges with revision IDs in report order.
 */
function qualifying(a: string, peers: Map<string, string[]>, minimum: number) {
  return [...peers]
    .filter(([, ids]) => ids.length >= minimum)
    .map(([b, ids]) => ({ a, b, ids: ids.reverse() }))
}

/**
 * Count peers one source at a time. Paths touched too rarely cannot form a qualifying pair.
 * @param index - File postings in reverse report order.
 * @param minimum - Required count of simultaneous touches.
 * @returns Qualifying edges with revision IDs in report order.
 */
function frequentPairs(index: Map<string, Commit[]>, minimum: number) {
  return [...index]
    .filter(([, rows]) => rows.length >= minimum)
    .flatMap(([a, rows]) =>
      qualifying(a, sharedRevisions(index, a, rows, minimum), minimum),
    )
    .sort((a, b) => b.ids.length - a.ids.length)
}

/**
 * Calculate co-change pairs and hubs without storing rejected pairs across the history.
 * @param commits - Selected revisions.
 * @param policy - Analysis thresholds.
 * @returns Frequent path pairs, hubs and omission counts for both limits.
 */
export function coupling(commits: Commit[], policy: Reporting) {
  const { index, skipped, budgetSkipped } = pairIndex(commits, policy)
  const coupled = frequentPairs(index, policy.cochangeMinimum)
  const neighbors = new Map<string, { path: string; count: number }[]>()
  /**
   * Register one side of a co-change relationship.
   * @param path - Source file.
   * @param peer - Associated file.
   * @param count - Shared change count.
   */
  function connect(path: string, peer: string, count: number) {
    append(neighbors, path, { path: peer, count })
  }
  for (const pair of coupled) {
    connect(pair.a, pair.b, pair.ids.length)
    connect(pair.b, pair.a, pair.ids.length)
  }
  const hubs = [...neighbors]
    .filter(([, edges]) => edges.length >= policy.couplingNeighbors)
    .map(([path, edges]) => ({ path, edges }))
    .sort((a, b) => b.edges.length - a.edges.length)
  return { coupled, hubs, skipped, budgetSkipped }
}
// Exclude the selected tag and all its scanned ancestors, including side branches.
/**
 * Exclude a revision and its known ancestors from the supplied history.
 * @param commits - Available commit graph.
 * @param revision - Revision ID defining the baseline.
 * @returns Commits outside that baseline ancestry.
 */
export function sinceRevision(commits: Commit[], revision: string) {
  const omitted = new Set([revision])
  for (const c of [...commits].reverse())
    if (omitted.has(c.id)) c.parents.forEach((id) => omitted.add(id))
  return commits.filter((c) => !omitted.has(c.id))
}
