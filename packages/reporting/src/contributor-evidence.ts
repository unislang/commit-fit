/** @file Classify observable changes without treating absent measurement as a success. */
import { defaultMeasureLabels } from '@commit-fit/i18n'
import {
  defaults,
  contributorDefaults,
  type Report,
  type Commit,
  type ChangedFile,
  type FunctionComplexity,
  type FileRole,
  type Evidence,
  type ProfileSignal,
} from '@commit-fit/domain'
import { named } from './review-history.js'
import { acceptedQualityStatuses } from './diagnostics.js'

export type Measure =
  'tests' | 'docs' | 'simpler' | 'growth' | 'gains' | 'losses' | 'followups'
export const measures = [
  'tests',
  'docs',
  'simpler',
  'growth',
  'gains',
  'losses',
  'followups',
] as const satisfies readonly Measure[]
export const measureLabels: Record<Measure, string> = defaultMeasureLabels
type Observation = { match: boolean; detail: string; source?: string }
type Observations = Partial<Record<Measure, Observation>>
type QualityChange = { up: boolean; down: boolean; details: Set<string> }
type Window = { start: number; end: number; duration: number }

/** Before and after measurements compared for each accepted quality event. */
const qualityMeasures = [
  'coverage',
  'mutationScore',
  'verifiedBehaviors',
] as const

/**
 * Read the contributor comparison policy, falling back to defaults.
 * @param report - Complete scan and measurement policy.
 * @returns Eligibility thresholds and excluded identities.
 */
export function contributorPolicy(report: Report) {
  return report.reporting?.contributors ?? contributorDefaults
}

/**
 * Read the function complexity review threshold, falling back to defaults.
 * @param report - Complete scan and measurement policy.
 * @returns Inclusive complexity threshold.
 */
export function complexityThreshold(report: Report) {
  return (
    report.reporting?.functionComplexity ??
    defaults.reporting.functionComplexity
  )
}

/**
 * Describe a practice or outcome by its own evidence, or by a stated fallback.
 * @param own - Evidence that the measure was met, if any.
 * @param fallback - Detail shown when the measure was not met.
 * @returns Whether the measure matched and the detail to cite.
 */
function observation(own: string | undefined, fallback: string): Observation {
  return { match: Boolean(own), detail: own ?? fallback }
}

/**
 * Normalize the quality statuses that count as accepted.
 * @param report - Saved accepted status configuration.
 * @returns Lowercase accepted statuses.
 */
function acceptedStatuses(report: Report) {
  const statuses = report.reporting?.qualityStatuses ?? acceptedQualityStatuses
  return new Set(statuses.map((s) => s.toLowerCase()))
}

/**
 * Select quality events whose status is accepted.
 * @param report - Saved quality events and accepted status configuration.
 * @returns Accepted quality events in recorded order.
 */
function qualityEvents(report: Report) {
  const accepted = acceptedStatuses(report)
  return (report.evidence ?? []).filter(
    (event) =>
      event.kind === 'quality' && accepted.has(event.status.toLowerCase()),
  )
}

/**
 * List the before and after comparisons one quality event supplies.
 * @param event - Accepted quality event.
 * @returns One reading per measured dimension, with its commit and citation.
 */
function qualityReadings(event: Evidence) {
  return qualityMeasures.flatMap((key) => {
    const metric = event.measurements?.[key]
    if (!metric) return []
    const detail =
      event.source +
      ' · ' +
      key +
      ' ' +
      String(metric.before) +
      ' → ' +
      String(metric.after)
    return [{ commit: event.commit, detail, ...metric }]
  })
}

/**
 * Index accepted before/after comparisons per revision, keeping conflicting directions visible.
 * @param report - Saved quality events and accepted status configuration.
 * @returns Evidence of gains and declines keyed by exact commit ID.
 */
function qualityIndex(report: Report) {
  const index = new Map<string, QualityChange>()
  for (const reading of qualityEvents(report).flatMap(qualityReadings)) {
    const change = index.get(reading.commit) ?? {
      up: false,
      down: false,
      details: new Set<string>(),
    }
    index.set(reading.commit, combine(change, reading))
  }
  return index
}

/**
 * Fold one comparison into a revision's accumulated directions and citations.
 * @param change - Directions and citations seen so far.
 * @param reading - Next before and after comparison with its citation.
 * @returns Directions that stay set once observed, with the added citation.
 */
function combine(
  change: QualityChange,
  reading: { before: number; after: number; detail: string },
): QualityChange {
  return {
    up: change.up || reading.after > reading.before,
    down: change.down || reading.after < reading.before,
    details: change.details.add(reading.detail),
  }
}

/**
 * Exclude deleted, newly created and unstable identities.
 * @param fn - Same-path function comparison.
 * @returns Whether both scores describe a persistent named function.
 */
function persistent(fn: FunctionComplexity) {
  return fn.before > 0 && fn.after > 0 && named(fn.name)
}

/**
 * Exclude deleted, newly created, unstable and low-complexity identities.
 * @param fn - Same-path function comparison.
 * @param threshold - Review threshold on either side of the diff.
 * @returns Whether both scores describe a persistent named function.
 */
function comparable(fn: FunctionComplexity, threshold: number) {
  return persistent(fn) && Math.max(fn.before, fn.after) >= threshold
}

/**
 * List the comparable function movements in one file with their citations.
 * @param file - Production file with a measured diff.
 * @param threshold - Configured complexity review level.
 * @returns Scores on both sides and a detail naming the path and function.
 */
function functionChanges(file: ChangedFile, threshold: number) {
  return (file.complexity?.functions ?? [])
    .filter((fn) => comparable(fn, threshold))
    .map((fn) => ({
      before: fn.before,
      after: fn.after,
      detail:
        file.path +
        ' · ' +
        fn.name +
        ' ' +
        String(fn.before) +
        ' → ' +
        String(fn.after),
    }))
}

/**
 * Cite the first movement in a list.
 * @param changes - Function movements in one direction.
 * @returns Detail of the first movement, if any.
 */
function firstDetail(changes: { detail: string }[]) {
  return changes.at(0)?.detail
}

/**
 * Detect direction on matched, surviving named functions at the review threshold.
 * @param sources - Production files with a measured diff.
 * @param threshold - Configured complexity review level.
 * @returns Independent evidence in each direction, or no opportunity for comparison.
 */
function complexity(sources: ChangedFile[], threshold: number): Observations {
  const changes = sources.flatMap((file) => functionChanges(file, threshold))
  const up = firstDetail(changes.filter((fn) => fn.before < fn.after))
  const down = firstDetail(changes.filter((fn) => fn.before > fn.after))
  const either = up ?? down
  if (either === undefined) return {}
  return {
    simpler: observation(down, either),
    growth: observation(up, either),
  }
}

/**
 * Report that no corrective link fell inside the observation window.
 * @returns An unmatched follow-up observation.
 */
function unlinked(): Observations {
  return {
    followups: {
      match: false,
      detail: 'No explicit link in the observation window',
    },
  }
}

/**
 * Check that a correction landed between the original and the end of history.
 * @param date - Time of the correcting revision, NaN when unknown.
 * @param window - Start of the original and end of history.
 * @returns Whether the date is known and inside the observed history.
 */
function inside(date: number, window: Window) {
  return date >= window.start && date <= window.end
}

/**
 * Classify a corrective link by when its source landed.
 * @param link - Correction that names the original revision.
 * @param date - Time of the correcting revision, NaN when unknown.
 * @param window - Start of the original, end of history and observation period.
 * @returns A match inside the period, no match after it, or nothing for unusable dates.
 */
function linkedFollowup(
  link: ProfileSignal,
  date: number,
  window: Window,
): Observations {
  if (!inside(date, window)) return {}
  if (date > window.start + window.duration) return unlinked()
  return {
    followups: {
      match: true,
      source: link.source,
      detail: 'Linked ' + link.kind + ' · ' + link.source.slice(0, 9),
    },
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
  /**
   * Read when a revision landed.
   * @param id - Exact commit ID.
   * @returns Epoch milliseconds, NaN for unknown revisions.
   */
  const time = (id: string) => dates.get(id) ?? NaN
  const end = time(report.head)
  const duration = days * 86400000
  const linked = new Map(
    report.profiles.flatMap((p) => p.signals.map((s) => [s.id, s] as const)),
  )
  return (id: string): Observations => {
    const start = time(id)
    if (!(start + duration <= end)) return {}
    const link = linked.get(id)
    if (!link) return unlinked()
    return linkedFollowup(link, time(link.source), { start, end, duration })
  }
}

/**
 * Identify positive line additions independently of component display labels.
 * @param files - Committed file deltas.
 * @param role - Path role from the scan policy.
 * @returns First qualifying path, if any.
 */
function addition(files: ChangedFile[], role: FileRole | undefined) {
  return files.find((f) => f.role === role && !f.binary && f.added > 0)?.path
}

/**
 * Observe test and documentation practice on revisions that add production lines.
 * @param sources - Production text files in the revision.
 * @param test - First test path with additions, if any.
 * @param docs - First documentation path with additions, if any.
 * @returns Both practices, or nothing when no production line was added.
 */
function practices(
  sources: ChangedFile[],
  test: string | undefined,
  docs: string | undefined,
): Observations {
  if (!sources.some((f) => f.added > 0)) return {}
  return {
    tests: observation(test, 'No test-file additions in this commit'),
    docs: observation(docs, 'No documentation-file additions in this commit'),
  }
}

/**
 * Report measured quality movement in each direction for a revision.
 * @param event - Accepted comparisons for the revision, if any.
 * @returns Gains and losses sharing one citation, or nothing when unmeasured.
 */
function qualityOutcome(event: QualityChange | undefined): Observations {
  if (!event) return {}
  const detail = [...event.details].join(' · ')
  return {
    gains: { match: event.up, detail },
    losses: { match: event.down, detail },
  }
}

/**
 * Prepare scoped observations with one pass over external evidence and follow-ups.
 * @param report - Repository snapshot and validated measurement policy.
 * @returns A function collecting eligible signals and independent test and documentation work.
 */
export function contributorEvidence(report: Report) {
  const quality = qualityIndex(report)
  const followups = followupIndex(
    report,
    contributorPolicy(report).followupDays,
  )
  const threshold = complexityThreshold(report)
  return (commit: Commit) => {
    const files = commit.files
    const sources = files.filter((f) => f.role === 'source' && !f.binary)
    const test = addition(files, 'test')
    const docs = addition(files, 'docs')
    const observed: Observations = {
      ...complexity(sources, threshold),
      ...practices(sources, test, docs),
      ...qualityOutcome(quality.get(commit.id)),
      ...(sources.length ? followups(commit.id) : {}),
    }
    return { observed, test: Boolean(test), docs: Boolean(docs) }
  }
}
