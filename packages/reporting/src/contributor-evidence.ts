/** @file Classify observable changes without treating absent measurement as a success. */
import {
  defaults,
  contributorDefaults,
  type Report,
  type Commit,
} from '@commit-fit/domain'
import { named } from './review-history.js'
import { acceptedQualityStatuses } from './diagnostics.js'

export const measures = [
  'tests',
  'docs',
  'simpler',
  'growth',
  'gains',
  'losses',
  'followups',
] as const
export type Measure = (typeof measures)[number]
export const measureLabels: Record<Measure, string> = {
  tests: 'Test additions',
  docs: 'Doc additions',
  simpler: 'Simplified',
  growth: 'More complex',
  gains: 'CI gains',
  losses: 'CI declines',
  followups: 'Linked fixes',
}
type Observation = { match: boolean; detail: string; source?: string }
type Observations = Partial<Record<Measure, Observation>>
type File = Commit['files'][number]

/**
 * Index accepted before/after comparisons per revision, keeping conflicting directions visible.
 * @param report - Saved quality events and accepted status configuration.
 * @returns Evidence of gains and declines keyed by exact commit ID.
 */
function qualityIndex(report: Report) {
  const statuses = report.reporting?.qualityStatuses ?? acceptedQualityStatuses
  const accepted = new Set(statuses.map((s) => s.toLowerCase()))
  const index = new Map<
    string,
    { up: boolean; down: boolean; details: Set<string> }
  >()
  for (const event of report.evidence ?? []) {
    if (event.kind !== 'quality' || !accepted.has(event.status.toLowerCase()))
      continue
    for (const key of [
      'coverage',
      'mutationScore',
      'verifiedBehaviors',
    ] as const) {
      const metric = event.measurements?.[key]
      if (!metric) continue
      const namedChange = index.get(event.commit) ?? {
        up: false,
        down: false,
        details: new Set<string>(),
      }
      namedChange.up ||= metric.after > metric.before
      namedChange.down ||= metric.after < metric.before
      namedChange.details.add(
        event.source +
          ' · ' +
          key +
          ' ' +
          String(metric.before) +
          ' → ' +
          String(metric.after),
      )
      index.set(event.commit, namedChange)
    }
  }
  return index
}

/**
 * Exclude deleted, newly created, unstable and low-complexity identities.
 * @param fn - Same-path function comparison.
 * @param threshold - Review threshold on either side of the diff.
 * @returns Whether both scores describe a persistent named function.
 */
function comparable(
  fn: NonNullable<File['complexity']>['functions'][number],
  threshold: number,
) {
  return (
    fn.before > 0 &&
    fn.after > 0 &&
    named(fn.name) &&
    Math.max(fn.before, fn.after) >= threshold
  )
}

/**
 * Detect direction on matched, surviving named functions at the review threshold.
 * @param sources - Production files with a measured diff.
 * @param threshold - Configured complexity review level.
 * @returns Independent evidence in each direction, or no opportunity for comparison.
 */
function complexity(sources: File[], threshold: number): Observations {
  let up = '',
    down = ''
  for (const file of sources) {
    for (const fn of file.complexity?.functions ?? []) {
      if (!comparable(fn, threshold)) continue
      const detail =
        file.path +
        ' · ' +
        fn.name +
        ' ' +
        String(fn.before) +
        ' → ' +
        String(fn.after)
      if (fn.before < fn.after) up ||= detail
      if (fn.before > fn.after) down ||= detail
    }
  }
  if (!up && !down) return {}
  return {
    simpler: { match: Boolean(down), detail: down || up },
    growth: { match: Boolean(up), detail: up || down },
  }
}

/**
 * Restrict corrective links to changes with a complete observation period.
 * @param report - Full history including corrections outside the selected filters.
 * @param days - Observation period in elapsed days.
 * @returns A lookup that counts each original revision at most once.
 */
function followupIndex(report: Report, days: number) {
  const dates = new Map(
    report.commits.map((c) => [c.id, Date.parse(c.committedAt ?? c.date)]),
  )
  const end = dates.get(report.head) ?? NaN
  const duration = days * 86400000
  const linked = new Map(
    report.profiles.flatMap((p) => p.signals.map((s) => [s.id, s] as const)),
  )
  return (id: string): Observations => {
    const start = dates.get(id) ?? NaN
    if (!(start + duration <= end)) return {}
    const link = linked.get(id)
    if (link) {
      const date = dates.get(link.source) ?? NaN
      if (!(date >= start && date <= end)) return {}
      if (date <= start + duration)
        return {
          followups: {
            match: true,
            source: link.source,
            detail: 'Linked ' + link.kind + ' · ' + link.source.slice(0, 9),
          },
        }
    }
    return {
      followups: {
        match: false,
        detail: 'No explicit link in the observation window',
      },
    }
  }
}

/**
 * Identify positive line additions independently of component display labels.
 * @param files - Committed file deltas.
 * @param role - Path role from the scan policy.
 * @returns First qualifying path, if any.
 */
function addition(files: File[], role: File['role']) {
  return files.find((f) => f.role === role && !f.binary && f.added > 0)?.path
}

/**
 * Prepare scoped observations with one pass over external evidence and follow-ups.
 * @param report - Repository snapshot and validated measurement policy.
 * @returns A function collecting eligible signals and independent test and documentation work.
 */
export function contributorEvidence(report: Report) {
  const quality = qualityIndex(report)
  const policy = report.reporting?.contributors ?? contributorDefaults
  const followups = followupIndex(report, policy.followupDays)
  const threshold =
    report.reporting?.functionComplexity ??
    defaults.reporting.functionComplexity
  return (commit: Commit) => {
    const files = commit.files
    const sources = files.filter((f) => f.role === 'source' && !f.binary)
    const test = addition(files, 'test')
    const docs = addition(files, 'docs')
    const observed: Observations = complexity(sources, threshold)
    if (sources.some((f) => f.added > 0)) {
      observed.tests = {
        match: Boolean(test),
        detail: test ?? 'No test-file additions in this commit',
      }
      observed.docs = {
        match: Boolean(docs),
        detail: docs ?? 'No documentation-file additions in this commit',
      }
    }
    const event = quality.get(commit.id)
    if (event) {
      const detail = [...event.details].join(' · ')
      observed.gains = { match: event.up, detail }
      observed.losses = { match: event.down, detail }
    }
    if (sources.length) Object.assign(observed, followups(commit.id))
    return { observed, test: Boolean(test), docs: Boolean(docs) }
  }
}
