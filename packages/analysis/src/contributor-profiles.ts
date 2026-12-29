/** @file Link explicit corrective references to unambiguous ancestors and aggregate review signals. */

import {
  defaults,
  type Commit,
  type Profile,
  type Finding,
} from '@commit-fit/domain'

// Only index prefix lengths actually used by follow-ups. Null marks ambiguity.
/**
 * Index only the revision prefix lengths actually referenced by follow-ups.
 * @param commits - Commits in scope.
 * @returns Prefix lookup with null for ambiguous prefixes.
 */
function linkIndex(commits: readonly Commit[]) {
  const lengths = new Set(
    commits.flatMap((c) => c.links.map((l) => l.target.length)),
  )
  const index = new Map<string, Commit | null>()
  for (const c of commits)
    for (const length of lengths) {
      if (length > c.id.length) continue
      const key = c.id.slice(0, length)
      index.set(key, index.has(key) ? null : c)
    }
  return index
}

// Traverse the scanned DAG only. Dates and traversal order do not prove ancestry.
/**
 * Traverse scanned parents until all targets are found or ancestry ends.
 * @param source - Follow-up revision.
 * @param byId - Available commits by ID.
 * @param targets - Referenced revision IDs.
 * @returns Visited ancestor IDs excluding missing history.
 */
function ancestorsOf(
  source: Commit,
  byId: ReadonlyMap<string, Commit>,
  targets: readonly string[],
) {
  const remaining = new Set(targets)
  const pending = [...source.parents]
  const seen = new Set<string>()
  while (pending.length && remaining.size) {
    const id = pending.pop()
    if (!id || seen.has(id)) continue
    const node = byId.get(id)
    if (!node) continue
    seen.add(id)
    remaining.delete(id)
    pending.push(...node.parents)
  }
  return seen
}

/**
 * Omit unmeasured boundaries and merge integrations from attribution.
 * @param commit - Revision being credited or referenced.
 * @returns Whether this change has an independently measured diff.
 */
function measurable(commit: Commit) {
  return commit.parents.length < 2 && !commit.diffUnavailable
}
/**
 * Rebuild contributor summaries and pairing suggestions from explicit links.
 * @param input - Parent-first history.
 * @param policy - Minimum evidence and share thresholds.
 * @returns Independent findings lists and contributor profiles.
 */
export function compile(
  input: readonly Commit[],
  policy = defaults.analysis.pairing,
) {
  const commits = input.map((c) => ({
    ...c,
    findings: c.findings.filter(
      (f) => f.rule !== 'Follow-up' && f.rule !== 'Pair review',
    ),
  }))
  const people = new Map<string, Profile>()
  const frequencies = new Map<string, Map<string, number>>()
  const latest = new Map<string, Commit>()
  const index = linkIndex(commits)
  const byId = new Map(commits.map((c) => [c.id, c]))
  const credited = new Set<string>()
  for (const c of commits) {
    if (!measurable(c)) continue
    const p: Profile = people.get(c.author) ?? {
      author: c.author,
      name: c.name,
      count: 0,
      churn: 0,
      signals: [],
      patterns: {},
      review: false,
    }
    people.set(c.author, p)
    latest.set(c.author, c)
    p.count++
    p.churn += c.added + c.deleted
    const counts = frequencies.get(c.author) ?? new Map<string, number>()
    for (const rule of new Set(c.findings.map((f) => f.rule)))
      counts.set(rule, (counts.get(rule) ?? 0) + 1)
    frequencies.set(c.author, counts)
    if (!c.links.length) continue
    const references = new Map<Commit, 'fix' | 'revert'>()
    for (const link of c.links) {
      const target = index.get(link.target)
      if (target && target !== c && measurable(target))
        references.set(target, link.kind)
    }
    const ancestors = ancestorsOf(
      c,
      byId,
      [...references.keys()].map((t) => t.id),
    )
    for (const [target, kind] of references) {
      if (!ancestors.has(target.id)) continue
      const owner = people.get(target.author)
      if (!owner) continue
      if (!credited.has(target.id)) {
        owner.signals.push({ id: target.id, source: c.id, date: c.date, kind })
        credited.add(target.id)
      }
      target.findings.push({
        rule: 'Follow-up',
        detail:
          kind + ' linked by ' + c.id.slice(0, 10) + '. Verify the reason.',
        severity: 'medium',
      })
    }
  }
  const profiles = [...people.values()]
  for (const p of profiles) {
    p.patterns = Object.fromEntries(frequencies.get(p.author) ?? [])
    p.review =
      p.count >= policy.minimumCommits &&
      p.signals.length >= policy.minimumLinked &&
      p.signals.length / p.count >= policy.minimumShare
    if (p.review)
      latest.get(p.author)?.findings.push({
        rule: 'Pair review',
        detail:
          'Check linked follow-ups in contributor history. Offer a second reviewer.',
        severity: 'medium',
      })
  }
  return { commits, profiles }
}

/**
 * Separate initial structural inventory from review alerts while preserving executable risks.
 * @param commit - Measured revision from the selected history.
 * @returns A detached baseline record for a repository root, or the unchanged non-root revision.
 */
export function baseline(commit: Commit): Commit {
  if (commit.parents.length || commit.baseline) return commit
  const inventory: Finding[] = []
  const findings: Finding[] = []
  for (const finding of commit.findings) {
    if (
      finding.location?.basis === 'measurement' ||
      finding.rule === 'Large patch' ||
      finding.rule === 'Test gap'
    )
      inventory.push(finding)
    else findings.push(finding)
  }
  return { ...commit, findings, baseline: { findings: inventory } }
}
