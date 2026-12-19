/** @file Detect dispersed changes, frequently co-edited files and concentrated churn. */

import { locatedPaths } from './file-scope.js'
import type { Commit, Reporting } from '@commit-fit/domain'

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
  const spread = []
  for (const c of commits) {
    const measure = entropy(c)
    if (
      measure.files >= policy.entropyFiles &&
      measure.share >= policy.entropyShare
    )
      spread.push({ id: c.id, title: c.title, ...measure })
  }
  return spread.sort((a, b) => b.bits - a.bits)
}
/**
 * Collect file history with churn, ownership and observed peak complexity.
 * @param commits - Selected revisions.
 * @param policy - Analysis thresholds.
 * @returns file history with churn, ownership and observed peak complexity.
 */
export function inventory(commits: Commit[], policy: Reporting) {
  const files = new Map<
    string,
    {
      ids: string[]
      authors: Map<string, string>
      peak: number | null
      churn: number
      flags: number
      associatedOnly: number
    }
  >()
  for (const c of commits) {
    const direct = locatedPaths(c)
    for (const f of c.files) {
      const file = files.get(f.path) ?? {
        ids: [],
        authors: new Map<string, string>(),
        peak: null,
        churn: 0,
        flags: 0,
        associatedOnly: 0,
      }
      file.ids.push(c.id)
      file.authors.set(c.author, c.name)
      file.churn += f.added + f.deleted
      if (direct.has(f.path)) file.flags++
      else if (c.findings.length) file.associatedOnly++
      for (const fn of f.complexity?.functions ?? [])
        file.peak = Math.max(file.peak ?? 0, fn.after)
      files.set(f.path, file)
    }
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
/**
 * Index whole revisions newest first. Count a pair once per revision against the budget
 * and omit the remaining older batches when the next one cannot fit.
 * @param commits - Parent-first selected history.
 * @param policy - Per-commit and total work limits.
 * @returns Path postings and separate counts for each kind of omission.
 */
function pairIndex(commits: Commit[], policy: Reporting) {
  const index = new Map<string, Commit[]>()
  let skipped = 0,
    budgetSkipped = 0
  let remaining = policy.cochangePairBudget
  for (let i = commits.length - 1; i >= 0; i--) {
    const c = commits[i]
    if (!c || c.files.length < 2) continue
    const count = c.files.length
    if (count > policy.cochangeMaxFiles) {
      skipped++
      continue
    }
    const pairs = (count * (count - 1)) / 2
    if (pairs > remaining) {
      remaining = 0
      budgetSkipped++
      continue
    }
    remaining -= pairs
    for (const file of c.files) {
      const rows = index.get(file.path) ?? []
      rows.push(c)
      index.set(file.path, rows)
    }
  }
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
  for (const c of rows) {
    for (const { path } of c.files) {
      if (path <= source || (index.get(path)?.length ?? 0) < minimum) continue
      const ids = peers.get(path) ?? []
      ids.push(c.id)
      peers.set(path, ids)
    }
  }
  return peers
}

/**
 * Count peers one source at a time. Paths touched too rarely cannot form a qualifying pair.
 * @param index - File postings in reverse report order.
 * @param minimum - Required count of simultaneous touches.
 * @returns Qualifying edges with revision IDs in report order.
 */
function frequentPairs(index: Map<string, Commit[]>, minimum: number) {
  const coupled: { a: string; b: string; ids: string[] }[] = []
  for (const [a, rows] of index) {
    if (rows.length < minimum) continue
    const peers = sharedRevisions(index, a, rows, minimum)
    for (const [b, ids] of peers)
      if (ids.length >= minimum) coupled.push({ a, b, ids: ids.reverse() })
  }
  return coupled.sort((a, b) => b.ids.length - a.ids.length)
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
    const edges = neighbors.get(path) ?? []
    edges.push({ path: peer, count })
    neighbors.set(path, edges)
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
    if (omitted.has(c.id)) for (const id of c.parents) omitted.add(id)
  return commits.filter((c) => !omitted.has(c.id))
}
