/** @file Compare observable contributor practices within a selection and retain commit evidence. */
import { createMessages } from '@commit-fit/i18n'
import { type Commit, type Report } from '@commit-fit/domain'
import {
  complexityThreshold,
  contributorEvidence,
  contributorPolicy,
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
  const ranked = qualified.some((r) => differs(first, r, metric))
  if (ranked) assignRanks(qualified, metric)
  return {
    rows: [...qualified, ...missing],
    qualified: qualified.length,
    ranked,
  }
}

/**
 * Tell whether a row's observed rate departs from a reference row.
 * @param reference - Row to compare against, absent before the first row.
 * @param row - Row under comparison.
 * @param metric - One explicit practice or outcome.
 * @returns Whether both rows exist and their rates are unequal.
 */
function differs(
  reference: ContributorRow | undefined,
  row: ContributorRow,
  metric: Measure,
) {
  return (
    reference !== undefined &&
    difference(reference.rates[metric], row.rates[metric]) !== 0
  )
}

/**
 * Number sorted rows so that equal rates share the earliest position.
 * @param qualified - Rows with enough evidence, best rate first.
 * @param metric - One explicit practice or outcome.
 */
function assignRanks(qualified: ContributorRow[], metric: Measure) {
  let rank = 1
  qualified.forEach((row, index) => {
    if (differs(qualified[index - 1], row, metric)) rank = index + 1
    row.rank = rank
  })
}

/** Reasons a revision is withheld from individual comparison, in precedence order. */
const exclusions = [
  {
    reason: 'unavailable',
    /**
     * Detect baselines, roots, merges and revisions without a diff.
     * @param c - Selected revision.
     * @returns Whether the revision has no comparable single-parent diff.
     */
    applies: (c: Commit) =>
      Boolean(c.baseline) ||
      c.parents.length !== 1 ||
      Boolean(c.diffUnavailable),
  },
  {
    reason: 'shared',
    /**
     * Detect work credited to more than one person.
     * @param c - Selected revision.
     * @returns Whether the revision names a co-author.
     */
    applies: (c: Commit) => Boolean(c.coauthored),
  },
  {
    reason: 'excluded',
    /**
     * Detect unattributed revisions and identities removed by policy.
     * @param c - Selected revision.
     * @param excluded - Normalized Git identities excluded by policy.
     * @returns Whether the author is missing or excluded.
     */
    applies: (c: Commit, excluded: ReadonlySet<string>) =>
      !c.author || excluded.has(c.author.toLowerCase()),
  },
  {
    reason: 'legacy',
    /**
     * Detect scans that predate file role classification.
     * @param c - Selected revision.
     * @returns Whether any changed file lacks a role.
     */
    applies: (c: Commit) => c.files.some((f) => !f.role),
  },
] as const

/**
 * Identify the first reason a revision lacks comparable individual evidence.
 * @param c - Selected revision.
 * @param excluded - Normalized Git identities excluded by policy.
 * @returns An exclusion counter or null when attribution is supported.
 */
function exclusion(c: Commit, excluded: ReadonlySet<string>) {
  const rule = exclusions.find((item) => item.applies(c, excluded))
  return rule ? rule.reason : null
}

/**
 * Count one observation of a measure when the revision was eligible for it.
 * @param count - Running rate for the measure.
 * @param value - Observation, absent when the revision is not eligible.
 */
function tally(count: Count, value: { match: boolean } | undefined) {
  if (!value) return
  count.eligible++
  count.hits += Number(value.match)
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
  measures.forEach((key) => {
    tally(row.rates[key], observed[key])
  })
  const example = observed[metric]
  if (example) row.examples.push({ id: c.id, date: c.date, ...example })
}

/**
 * Find or create the accumulator for a revision's author.
 * @param grouped - Accumulators keyed by Git identity.
 * @param c - Eligible revision.
 * @returns The author's accumulator, registered in the index.
 */
function rowFor(grouped: Map<string, ContributorRow>, c: Commit) {
  const row = grouped.get(c.author) ?? start(c)
  grouped.set(c.author, row)
  return row
}

/**
 * Construct the policy and correction indexes once per immutable report.
 * @param report - Complete scan and measurement policy.
 * @returns A reader for successive filtered histories.
 */
function comparisonReader(report: Report) {
  const policy = contributorPolicy(report)
  const excluded = new Set(
    policy.excludeAuthors.map((name) => name.toLowerCase()),
  )
  const observe = contributorEvidence(report)

  const threshold = complexityThreshold(report)
  const { minimumChanges, followupDays } = policy
  return (selected: readonly Commit[], metric: Measure) => {
    const grouped = new Map<string, ContributorRow>()
    const skipped = { shared: 0, unavailable: 0, excluded: 0, legacy: 0 }
    for (const c of selected) {
      const reason = exclusion(c, excluded)
      if (reason) skipped[reason]++
      else recordRevision(rowFor(grouped, c), c, observe, metric)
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
 * Choose the message that states whether contributors were ranked.
 * @param ranked - Whether enough evidence distinguished two rates.
 * @returns Message key for the ranking sentence.
 */
const rankingMessage = (ranked: boolean) =>
  ranked ? ('ranking' as const) : ('noRanking' as const)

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
    text(rankingMessage(ranked)),
    text('minimumEvidence', { count: minimumChanges }),
    skipped.legacy ? text('rescan') : '',
  ]
    .join(' ')
    .trim()
}
