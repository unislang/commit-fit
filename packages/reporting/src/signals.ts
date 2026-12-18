/** @file Detect dispersed changes, frequently co-edited files and concentrated churn. */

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
 * Accumulate change hotspots and cap pair enumeration on large changes.
 * @param commits - History in scope.
 * @param policy - Thresholds and pair computation limits.
 * @returns File inventory, dispersion, coupling and skipped counts.
 */
export function signals(commits: Commit[], policy: Reporting) {
  const files = new Map<
    string,
    {
      ids: string[]
      authors: Map<string, string>
      peak: number | null
      churn: number
      flags: number
    }
  >()
  const pairs = new Map<string, { a: string; b: string; ids: string[] }>()
  const spread = []
  let skipped = 0
  for (const c of commits) {
    const measure = entropy(c)
    if (
      measure.files >= policy.entropyFiles &&
      measure.share >= policy.entropyShare
    )
      spread.push({ id: c.id, title: c.title, ...measure })
    for (const f of c.files) {
      const file = files.get(f.path) ?? {
        ids: [],
        authors: new Map<string, string>(),
        peak: null,
        churn: 0,
        flags: 0,
      }
      file.ids.push(c.id)
      file.authors.set(c.author, c.name)
      file.churn += f.added + f.deleted
      if (c.findings.length) file.flags++
      for (const fn of f.complexity?.functions ?? [])
        file.peak = Math.max(file.peak ?? 0, fn.after)
      files.set(f.path, file)
    }
    if (c.files.length > policy.cochangeMaxFiles) {
      skipped++
      continue
    }
    const paths = c.files.map((f) => f.path).sort()
    for (const [index, a] of paths.entries())
      for (const b of paths.slice(index + 1)) {
        const key = a + '\0' + b
        const pair = pairs.get(key) ?? { a, b, ids: [] }
        pair.ids.push(c.id)
        pairs.set(key, pair)
      }
  }
  const inventory = [...files]
    .map(([path, file]) => ({
      path,
      ...file,
      authors: [...file.authors.values()],
      frequent: file.ids.length >= policy.frequentChanges,
      complex: file.peak !== null && file.peak >= policy.functionComplexity,
    }))
    .sort((a, b) => b.ids.length - a.ids.length || b.churn - a.churn)
  const coupled = [...pairs.values()]
    .filter((p) => p.ids.length >= policy.cochangeMinimum)
    .sort((a, b) => b.ids.length - a.ids.length)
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
  return {
    hubs,
    inventory,
    spread: spread.sort((a, b) => b.bits - a.bits),
    coupled,
    skipped,
  }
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
