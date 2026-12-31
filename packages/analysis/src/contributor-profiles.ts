/** @file Link explicit corrective references to unambiguous ancestors and aggregate review signals. */

import {
  defaults,
  type Commit,
  type Profile,
  type Finding,
} from '@commit-fit/domain'

type Kind = 'fix' | 'revert'
type Pairing = typeof defaults.analysis.pairing
type Entry = { profile: Profile; counts: Map<string, number>; latest: Commit }
type Ledger = {
  readonly people: Map<string, Entry>
  readonly index: ReadonlyMap<string, Commit | null>
  readonly byId: ReadonlyMap<string, Commit>
  readonly credited: Set<string>
}

/**
 * Record a prefix owner, or mark the prefix ambiguous when it is already taken.
 * @param index - Prefix lookup being built.
 * @param key - Revision prefix.
 * @param commit - Commit whose ID starts with the prefix.
 */
function claim(index: Map<string, Commit | null>, key: string, commit: Commit) {
  index.set(key, index.has(key) ? null : commit)
}

// Only index prefix lengths actually used by follow-ups. Null marks ambiguity.
/**
 * Index only the revision prefix lengths actually referenced by follow-ups.
 * @param commits - Commits in scope.
 * @returns Prefix lookup with null for ambiguous prefixes.
 */
function linkIndex(commits: readonly Commit[]) {
  const lengths = [
    ...new Set(commits.flatMap((c) => c.links.map((l) => l.target.length))),
  ]
  const index = new Map<string, Commit | null>()
  for (const c of commits)
    for (const length of lengths.filter((n) => n <= c.id.length))
      claim(index, c.id.slice(0, length), c)
  return index
}

/**
 * Resolve a pending parent that has not been visited and is part of the scan.
 * @param id - Candidate parent ID.
 * @param byId - Available commits by ID.
 * @param seen - Visited ancestor IDs.
 * @returns The scanned commit, or undefined for visited or missing history.
 */
function unvisited(
  id: string | undefined,
  byId: ReadonlyMap<string, Commit>,
  seen: ReadonlySet<string>,
) {
  if (!id || seen.has(id)) return undefined
  return byId.get(id)
}

/**
 * Decide whether the ancestry search still has parents and targets left.
 * @param pending - Parents awaiting a visit.
 * @param remaining - Targets not yet found.
 * @returns Whether another parent should be visited.
 */
function searching(pending: readonly string[], remaining: ReadonlySet<string>) {
  return pending.length > 0 && remaining.size > 0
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
  while (searching(pending, remaining)) {
    const node = unvisited(pending.pop(), byId, seen)
    if (!node) continue
    seen.add(node.id)
    remaining.delete(node.id)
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
 * Identify findings that an earlier compilation derived from links.
 * @param finding - Finding on an input commit.
 * @returns Whether the finding is rebuilt by every compilation.
 */
function derived(finding: Finding) {
  return ['Follow-up', 'Pair review'].includes(finding.rule)
}

/**
 * Find or start the running summary for the author of a commit.
 * @param ledger - Running contributor state.
 * @param commit - Measured revision by the author.
 * @returns The author's profile, pattern counts and latest commit.
 */
function entryOf(ledger: Ledger, commit: Commit) {
  const entry = ledger.people.get(commit.author) ?? {
    profile: {
      author: commit.author,
      name: commit.name,
      count: 0,
      churn: 0,
      signals: [],
      patterns: {},
      review: false,
    },
    counts: new Map<string, number>(),
    latest: commit,
  }
  ledger.people.set(commit.author, entry)
  return entry
}

/**
 * Add one measured commit to its author's volume and pattern counts.
 * @param ledger - Running contributor state.
 * @param commit - Measured revision.
 */
function tally(ledger: Ledger, commit: Commit) {
  const entry = entryOf(ledger, commit)
  entry.latest = commit
  entry.profile.count++
  entry.profile.churn += commit.added + commit.deleted
  for (const rule of new Set(commit.findings.map((f) => f.rule)))
    entry.counts.set(rule, (entry.counts.get(rule) ?? 0) + 1)
}

/**
 * Accept a link target that is unambiguous, distinct and independently measured.
 * @param target - Indexed commit, null for an ambiguous prefix or undefined when unknown.
 * @param source - Follow-up revision holding the link.
 * @returns Whether the target can receive a corrective signal.
 */
function linkable(
  target: Commit | null | undefined,
  source: Commit,
): target is Commit {
  return target != null && target !== source && measurable(target)
}

/**
 * Resolve the explicit links of a follow-up to distinct measured commits.
 * @param ledger - Running contributor state.
 * @param source - Follow-up revision.
 * @returns Each referenced commit with the kind of its last link.
 */
function references(ledger: Ledger, source: Commit) {
  const found = new Map<Commit, Kind>()
  for (const link of source.links) {
    const target = ledger.index.get(link.target)
    if (linkable(target, source)) found.set(target, link.kind)
  }
  return found
}

/**
 * Credit a corrected ancestor once and annotate it with the follow-up.
 * @param ledger - Running contributor state.
 * @param source - Follow-up revision.
 * @param target - Corrected ancestor.
 * @param kind - Whether the follow-up fixes or reverts the ancestor.
 */
function credit(ledger: Ledger, source: Commit, target: Commit, kind: Kind) {
  const owner = ledger.people.get(target.author)
  if (!owner) return
  if (!ledger.credited.has(target.id)) {
    owner.profile.signals.push({
      id: target.id,
      source: source.id,
      date: source.date,
      kind,
    })
    ledger.credited.add(target.id)
  }
  target.findings.push({
    rule: 'Follow-up',
    detail:
      kind + ' linked by ' + source.id.slice(0, 10) + '. Verify the reason.',
    severity: 'medium',
  })
}

/**
 * Credit every referenced commit that is a scanned ancestor of the follow-up.
 * @param ledger - Running contributor state.
 * @param source - Follow-up revision.
 */
function linkCorrections(ledger: Ledger, source: Commit) {
  const found = references(ledger, source)
  const ancestors = ancestorsOf(
    source,
    ledger.byId,
    [...found.keys()].map((t) => t.id),
  )
  for (const [target, kind] of found)
    if (ancestors.has(target.id)) credit(ledger, source, target, kind)
}

/**
 * Compare a contributor's linked follow-ups with the pairing thresholds.
 * @param profile - Contributor totals and signals.
 * @param policy - Minimum evidence and share thresholds.
 * @returns Whether a second reviewer should be offered.
 */
function needsReview(profile: Profile, policy: Pairing) {
  return (
    profile.count >= policy.minimumCommits &&
    profile.signals.length >= policy.minimumLinked &&
    profile.signals.length / profile.count >= policy.minimumShare
  )
}

/**
 * Publish pattern counts and flag the latest commit of a contributor needing review.
 * @param entry - Contributor profile, pattern counts and latest commit.
 * @param policy - Minimum evidence and share thresholds.
 * @returns The completed profile.
 */
function finish(entry: Entry, policy: Pairing) {
  const { profile } = entry
  profile.patterns = Object.fromEntries(entry.counts)
  profile.review = needsReview(profile, policy)
  if (profile.review)
    entry.latest.findings.push({
      rule: 'Pair review',
      detail:
        'Check linked follow-ups in contributor history. Offer a second reviewer.',
      severity: 'medium',
    })
  return profile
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
    findings: c.findings.filter((f) => !derived(f)),
  }))
  const ledger: Ledger = {
    people: new Map(),
    index: linkIndex(commits),
    byId: new Map(commits.map((c) => [c.id, c])),
    credited: new Set(),
  }
  for (const c of commits.filter(measurable)) {
    tally(ledger, c)
    linkCorrections(ledger, c)
  }
  const profiles = [...ledger.people.values()].map((e) => finish(e, policy))
  return { commits, profiles }
}

/**
 * Tell structural inventory from findings that remain review alerts.
 * @param finding - Finding on a repository root.
 * @returns Whether the finding describes initial inventory.
 */
function inventoried(finding: Finding) {
  return (
    finding.location?.basis === 'measurement' ||
    ['Large patch', 'Test gap'].includes(finding.rule)
  )
}

/**
 * Separate initial structural inventory from review alerts while preserving executable risks.
 * @param commit - Measured revision from the selected history.
 * @returns A detached baseline record for a repository root, or the unchanged non-root revision.
 */
export function baseline(commit: Commit): Commit {
  if (commit.parents.length || commit.baseline) return commit
  return {
    ...commit,
    findings: commit.findings.filter((f) => !inventoried(f)),
    baseline: { findings: commit.findings.filter(inventoried) },
  }
}
