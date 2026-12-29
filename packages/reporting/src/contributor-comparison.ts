/** @file Compare observable contributor practices within a selection and retain commit evidence. */
import { createMessages } from '@commit-fit/i18n'
import {
  contributorDefaults,
  defaults,
  type Commit,
  type Report,
} from '@commit-fit/domain'
import {
  contributorEvidence,
  measures,
  type Measure,
} from './contributor-evidence.js'

type Count = { hits: number; eligible: number }
export type Example = {
  id: string
  date: string
  match: boolean
  detail: string
  source?: string
}
export type ContributorRow = {
  author: string
  name: string
  changes: number
  testChanges: number
  docChanges: number
  rates: Record<Measure, Count>
  examples: Example[]
  rank: number | null
}

/**
 * Initialize separate denominators for each practice and outcome.
 * @param c - First eligible change attributed to the identity.
 * @returns An accumulator detached from the scanned report.
 */
function start(c: Commit): ContributorRow {
  /** Allocate one independent rate.
   * @returns An unmeasured counter.
   */
  function counter(): Count {
    return { hits: 0, eligible: 0 }
  }
  const rates = {
    tests: counter(),
    docs: counter(),
    simpler: counter(),
    growth: counter(),
    gains: counter(),
    losses: counter(),
    followups: counter(),
  }
  return {
    author: c.author,
    name: c.name,
    changes: 0,
    testChanges: 0,
    docChanges: 0,
    rates,
    examples: [],
    rank: null,
  }
}

/**
 * Compare proportions before rounding, retaining exact ties across different exposure counts.
 * @param left - One measured group.
 * @param right - Another group with at least one observation.
 * @returns Negative if the left group's observed rate is higher.
 */
function difference(left: Count, right: Count) {
  return right.hits * left.eligible - left.hits * right.eligible
}

/**
 * Assign competition ranks only where enough eligible observations distinguish two rates.
 * @param rows - New accumulators in this selection.
 * @param metric - One explicit practice or outcome.
 * @param minimum - Required observations for this metric per author.
 * @returns Ordered rows with tied rates sharing rank and small samples unranked.
 */
function order(rows: ContributorRow[], metric: Measure, minimum: number) {
  const qualified = rows.filter((r) => r.rates[metric].eligible >= minimum)
  const missing = rows.filter((r) => r.rates[metric].eligible < minimum)
  qualified.sort(
    (a, b) =>
      difference(a.rates[metric], b.rates[metric]) ||
      a.author.localeCompare(b.author),
  )
  missing.sort((a, b) => a.author.localeCompare(b.author))
  const first = qualified.at(0)
  const ranked = Boolean(
    first &&
    qualified.some((r) => difference(first.rates[metric], r.rates[metric])),
  )
  let rank = 1
  if (ranked)
    for (const [i, r] of qualified.entries()) {
      const previous = qualified[i - 1]
      if (previous && difference(previous.rates[metric], r.rates[metric]))
        rank = i + 1
      r.rank = rank
    }
  return {
    rows: [...qualified, ...missing],
    qualified: qualified.length,
    ranked,
  }
}

/**
 * Identify the first reason a revision lacks comparable individual evidence.
 * @param c - Selected revision.
 * @param excluded - Normalized Git identities excluded by policy.
 * @returns An exclusion counter or null when attribution is supported.
 */
function exclusion(c: Commit, excluded: ReadonlySet<string>) {
  if (c.baseline || c.parents.length !== 1 || c.diffUnavailable)
    return 'unavailable'
  if (c.coauthored) return 'shared'
  if (!c.author || excluded.has(c.author.toLowerCase())) return 'excluded'
  return c.files.some((f) => !f.role) ? 'legacy' : null
}

/**
 * Add a single eligible revision and preserve examples for the active metric.
 * @param row - Accumulator local to this selection.
 * @param c - Complete revision to evaluate.
 * @param observe - Report-level evidence reader.
 * @param metric - Active measure.
 */
function recordRevision(
  row: ContributorRow,
  c: Commit,
  observe: ReturnType<typeof contributorEvidence>,
  metric: Measure,
) {
  const { test, docs, observed } = observe(c)
  row.changes++
  row.testChanges += Number(test)
  row.docChanges += Number(docs)
  for (const key of measures) {
    const value = observed[key]
    if (!value) continue
    row.rates[key].eligible++
    row.rates[key].hits += Number(value.match)
    if (key === metric) row.examples.push({ id: c.id, date: c.date, ...value })
  }
}

/**
 * Construct the policy and correction indexes once per immutable report.
 * @param report - Complete scan and measurement policy.
 * @returns A reader for successive filtered histories.
 */
function comparisonReader(report: Report) {
  const policy = report.reporting?.contributors ?? contributorDefaults
  const excluded = new Set(
    policy.excludeAuthors.map((name) => name.toLowerCase()),
  )
  const observe = contributorEvidence(report)

  const threshold =
    report.reporting?.functionComplexity ??
    defaults.reporting.functionComplexity
  const { minimumChanges, followupDays } = policy
  return (selected: readonly Commit[], metric: Measure) => {
    const grouped = new Map<string, ContributorRow>()
    const skipped = { shared: 0, unavailable: 0, excluded: 0, legacy: 0 }
    for (const c of selected) {
      const reason = exclusion(c, excluded)
      if (reason) {
        skipped[reason]++
        continue
      }
      const row = grouped.get(c.author) ?? start(c)
      grouped.set(c.author, row)
      recordRevision(row, c, observe, metric)
    }

    return {
      metric,
      minimumChanges,
      followupDays,
      threshold,
      skipped,
      ...order([...grouped.values()], metric, minimumChanges),
    }
  }
}

/**
 * Build a reusable dashboard query that compares complete revisions after file filtering.
 * @param report - Source snapshot used for author and file evidence.
 * @returns Reader retaining only the caller's selected revisions and their order.
 */
export function contributorQuery(report: Report) {
  const revisions = new Map(report.commits.map((commit) => [commit.id, commit]))
  const compare = comparisonReader(report)
  return (selected: readonly Commit[], metric: Measure) =>
    compare(
      selected.map((commit) => revisions.get(commit.id) ?? commit),
      metric,
    )
}

/**
 * Group selected changes by resolved Git author without attributing shared or unavailable diffs.
 * @param report - Saved evidence including corrective references outside the active filters.
 * @param selected - Revisions matched by dashboard or CLI filters.
 * @param metric - Explicit comparison dimension that controls ordering and drill-down.
 * @returns Rates, sample requirements, skipped changes and provenance for one dimension.
 */
export function compareContributors(
  report: Report,
  selected: readonly Commit[],
  metric: Measure,
) {
  return comparisonReader(report)(selected, metric)
}

/**
 * Explain the selected denominator and any reason to withhold a rank.
 * @param comparison - One scoped comparison with its eligibility settings.
 * @param text - Localized message formatter for CLI and dashboard consumers.
 * @returns Shared guidance for interactive and terminal views.
 */
export function comparisonNote(
  comparison: ReturnType<typeof compareContributors>,
  text = createMessages().text,
) {
  const { metric, minimumChanges, followupDays, threshold, ranked, skipped } =
    comparison
  return [
    text(`${metric}Help`, { threshold, days: followupDays }),
    text(ranked ? 'ranking' : 'noRanking'),
    text('minimumEvidence', { count: minimumChanges }),
    skipped.legacy ? text('rescan') : '',
  ]
    .join(' ')
    .trim()
}
