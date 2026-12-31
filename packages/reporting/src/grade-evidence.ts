/** @file Convert exact revision evidence into independent observations for each grading period. */
import {
  defaults,
  type Commit,
  type Evidence,
  type GradingPolicy,
  type Report,
  type ChangedFile,
} from '@commit-fit/domain'
import { acceptedQualityStatuses } from './diagnostics.js'

export type Observation = {
  possible: boolean
  flagged?: boolean | undefined
  critical?: boolean | undefined
}
type Result = { flagged: boolean; critical?: boolean }
type Measures = { safety?: Result; verification?: Result; security?: Result }
type Reading = [keyof Measures, Result | undefined] | undefined
type Statuses = { accepted: ReadonlySet<string>; critical: ReadonlySet<string> }
type Reader = (event: Evidence, status: string, statuses: Statuses) => Reading
const reviewStatuses = ['cleared', 'confirmed-defect']
const controlKinds = ['security', 'incident']

/**
 * Separate missing measurements from a stable measured outcome.
 * @param event - One accepted CI comparison.
 * @returns Whether any verification measure declined, when comparable.
 */
function verification(event: Evidence) {
  const m = event.measurements
  if (!m) return
  const values = [m.coverage, m.mutationScore, m.verifiedBehaviors].filter(
    (v) => v !== undefined,
  )
  if (values.length) return { flagged: values.some((v) => v.after < v.before) }
  return undefined
}

/**
 * Convert a security or incident status to a measured result.
 * @param status - Normalized event status.
 * @param critical - Statuses that require immediate action.
 * @returns A confirmed outcome or an unknown result.
 */
function controlResult(
  status: string,
  critical: ReadonlySet<string>,
): Result | undefined {
  if (critical.has(status)) return { flagged: true, critical: true }
  if (['cleared', 'passed', 'confirmed'].includes(status))
    return { flagged: status === 'confirmed' }
  return undefined
}

/**
 * Read an accepted CI comparison as verification evidence.
 * @param event - Quality event linked to a revision.
 * @param status - Lowercase event status.
 * @param statuses - Accepted and critical status sets.
 * @returns The verification outcome, or nothing for other statuses.
 */
function qualityOutcome(
  event: Evidence,
  status: string,
  statuses: Statuses,
): Reading {
  if (!statuses.accepted.has(status)) return undefined
  return ['verification', verification(event)]
}

/**
 * Read a concluded review as change-safety evidence.
 * @param _event - Review event linked to a revision.
 * @param status - Lowercase event status.
 * @returns The safety outcome, or nothing for an open review.
 */
function reviewOutcome(_event: Evidence, status: string): Reading {
  if (!reviewStatuses.includes(status)) return undefined
  return ['safety', { flagged: status === 'confirmed-defect' }]
}

/**
 * Read a security control result.
 * @param _event - Security event linked to a revision.
 * @param status - Lowercase event status.
 * @param statuses - Accepted and critical status sets.
 * @returns The security axis with a confirmed or unknown result.
 */
function securityOutcome(
  _event: Evidence,
  status: string,
  statuses: Statuses,
): Reading {
  return ['security', controlResult(status, statuses.critical)]
}

/**
 * Read an incident as change-safety evidence.
 * @param _event - Incident event linked to a revision.
 * @param status - Lowercase event status.
 * @param statuses - Accepted and critical status sets.
 * @returns The safety axis with a confirmed or unknown result.
 */
function incidentOutcome(
  _event: Evidence,
  status: string,
  statuses: Statuses,
): Reading {
  return ['safety', controlResult(status, statuses.critical)]
}

const readers = new Map<string, Reader>([
  ['quality', qualityOutcome],
  ['review', reviewOutcome],
  ['security', securityOutcome],
  ['incident', incidentOutcome],
])

/**
 * Interpret explicit external outcomes. Unrecognized statuses carry no evidence.
 * @param event - Validated event linked to a revision.
 * @param statuses - Allowed quality statuses and explicit failure statuses.
 * @returns Axis and outcome or no observation.
 */
function outcome(event: Evidence, statuses: Statuses): Reading {
  return readers.get(event.kind)?.(event, event.status.toLowerCase(), statuses)
}

/**
 * Check both the event timestamp and the existence of its linked revision.
 * @param event - Imported result.
 * @param dates - Scanned revision times.
 * @param end - Inclusive cutoff.
 * @returns Whether this event was observable by the end of the window.
 */
function observable(
  event: Evidence,
  dates: ReadonlyMap<string, number>,
  end: number,
) {
  const date = Date.parse(event.date)
  return date <= end && date >= (dates.get(event.commit) ?? Infinity)
}

/**
 * Decide whether a new result supersedes the retained one.
 * @param previous - Result already retained for the axis, if any.
 * @param next - Accepted outcome for the same revision.
 * @returns Whether no failure is retained yet or the new result is critical.
 */
function supersedes(previous: Result | undefined, next: Result) {
  return !previous?.flagged || next.critical === true
}

/**
 * Merge one result into the window index, with confirmed failures taking precedence.
 * @param byId - Accumulator owned by this period.
 * @param id - Exact scanned revision.
 * @param axis - Measured area.
 * @param next - Accepted outcome for this revision.
 */
function retain(
  byId: Map<string, Measures>,
  id: string,
  axis: keyof Measures,
  next: Result,
) {
  const current = byId.get(id) ?? {}
  if (supersedes(current[axis], next)) current[axis] = next
  byId.set(id, current)
}

/**
 * Retain an interpreted event only when it carries a measured result.
 * @param byId - Accumulator owned by this period.
 * @param id - Exact scanned revision.
 * @param item - Axis and outcome, or no observation.
 */
function retainOutcome(byId: Map<string, Measures>, id: string, item: Reading) {
  if (!item?.[1]) return
  retain(byId, id, item[0], item[1])
}

/**
 * Build a case-insensitive status lookup.
 * @param values - Configured status names.
 * @returns Lowercase status names.
 */
function lowered(values: readonly string[]) {
  return new Set(values.map((v) => v.toLowerCase()))
}

/**
 * Read imported outcomes, treating a report without any as empty.
 * @param report - Scan supplying external events.
 * @returns Imported events in their recorded order.
 */
function imported(report: Report) {
  return report.evidence ?? []
}

/**
 * Resolve the quality statuses that count as accepted measurements.
 * @param report - Scan supplying the status policy.
 * @returns Lowercase accepted statuses.
 */
function acceptedStatuses(report: Report) {
  return lowered(report.reporting?.qualityStatuses ?? acceptedQualityStatuses)
}

/**
 * Retain the worst accepted observation per axis and commit. Do not let later events rewrite an earlier window.
 * @param report - Scan supplying external events and status policy.
 * @param policy - Versioned grading settings.
 * @param dates - Eligible commit timestamps.
 * @param end - Inclusive observation cutoff.
 * @returns Exact-ID index of known outcomes.
 */
function index(
  report: Report,
  policy: GradingPolicy,
  dates: Map<string, number>,
  end: number,
) {
  const statuses = {
    accepted: acceptedStatuses(report),
    critical: lowered(policy.criticalStatuses),
  }
  const byId = new Map<string, Measures>()
  const events = imported(report).filter((e) => observable(e, dates, end))
  for (const event of events)
    retainOutcome(byId, event.commit, outcome(event, statuses))
  return byId
}

/**
 * Recognize a security or incident event with a critical status.
 * @param event - Imported result.
 * @param critical - Lowercase statuses that require immediate action.
 * @returns Whether the event is a confirmed critical control failure.
 */
function criticalControl(event: Evidence, critical: ReadonlySet<string>) {
  return (
    controlKinds.includes(event.kind) &&
    critical.has(event.status.toLowerCase())
  )
}

/**
 * Name the graded area a critical control event affects.
 * @param event - Security or incident event.
 * @returns Security for security events and safety for incidents.
 */
function failureArea(event: Evidence) {
  return event.kind === 'security' ? 'security' : 'safety'
}

/**
 * Keep current critical events visible when the linked change is older, a merge or outside normal diff analysis.
 * @param report - Scanned revisions and imported outcomes.
 * @param policy - Accepted critical statuses.
 * @param dates - IDs already handled by the ordinary observer.
 * @param end - Inclusive event cutoff.
 * @returns Uniquely linked exceptional failures by affected area.
 */
export function lateFailures(
  report: Report,
  policy: GradingPolicy,
  dates: ReadonlyMap<string, number>,
  end: number,
) {
  const start = end - policy.windowDays * 86400000
  const critical = lowered(policy.criticalStatuses)
  const events = imported(report).filter(
    (event) => criticalControl(event, critical) && !dates.has(event.commit),
  )
  const failures = { security: new Set<string>(), safety: new Set<string>() }
  if (!events.length) return failures
  const scanned = new Map(
    report.commits.map((c) => [c.id, Date.parse(c.committedAt ?? c.date)]),
  )
  const current = events.filter(
    (event) =>
      Date.parse(event.date) > start && observable(event, scanned, end),
  )
  for (const event of current) failures[failureArea(event)].add(event.commit)
  return failures
}

/**
 * Detect a function at or above the review level that became more complex.
 * @param file - Production text file.
 * @param limit - Function complexity review level.
 * @returns Whether any measured function grew past the threshold.
 */
function grew(file: ChangedFile, limit: number) {
  // The analyzer stores function deltas only. An empty list can be a stable measurement.
  return Boolean(
    file.complexity?.functions.some(
      (fn) => fn.after >= limit && fn.after > fn.before,
    ),
  )
}

/**
 * Count growth at or above the configured function threshold, once per revision.
 * @param files - Production text files.
 * @param limit - Function complexity review level.
 * @returns An observation when at least one production file was measured.
 */
function growth(files: ChangedFile[], limit: number): Observation {
  if (files.some((file) => grew(file, limit)))
    return { possible: true, flagged: true }
  const measured = files.some((file) => Boolean(file.complexity))
  return { possible: files.length > 0, flagged: measured ? false : undefined }
}

/**
 * Recognize a linked review or incident that confirmed a failure.
 * @param result - Linked review or incident evidence.
 * @returns Whether an adverse outcome was confirmed.
 */
function confirmed(result: Result | undefined) {
  return result?.flagged === true
}

/**
 * Check for a complete review of a production change.
 * @param c - Candidate change.
 * @param source - Whether production code changed.
 * @returns Whether review findings can stand in for an external outcome.
 */
function fullReview(c: Commit, source: boolean) {
  return source && c.reviewed === 'full'
}

/**
 * Report linked evidence as it stands, eligible when production code changed or evidence exists.
 * @param source - Whether production code changed.
 * @param result - Linked review or incident evidence.
 * @returns An eligibility flag and any linked result.
 */
function linked(source: boolean, result: Result | undefined): Observation {
  return { possible: source || Boolean(result), ...result }
}

/**
 * Combine complete change reviews with explicit review and incident outcomes.
 * @param c - Candidate change.
 * @param source - Whether production code changed.
 * @param result - Linked review or incident evidence.
 * @returns An eligibility flag and any observed adverse result.
 */
function safety(
  c: Commit,
  source: boolean,
  result: Result | undefined,
): Observation {
  if (confirmed(result) || !fullReview(c, source)) return linked(source, result)
  return {
    possible: true,
    flagged: c.findings.some((f) => f.rule === 'DIFF defect signal'),
  }
}

/**
 * Check whether a revision carries any of the given tags.
 * @param c - Candidate change.
 * @param tags - Tags of interest.
 * @returns Whether at least one tag matches.
 */
function tagged(c: Commit, tags: ReadonlySet<string>) {
  return c.tags?.some((tag) => tags.has(tag)) === true
}

/**
 * Prepare a window-scoped observer. Static warnings alone cannot confirm failures.
 * @param report - Complete snapshot with source roles and policy.
 * @param policy - Resolved grading configuration.
 * @param dates - Revision dates within this window.
 * @param end - Inclusive end timestamp.
 * @returns An observer emitting at most one result per dimension for each commit.
 */
export function gradeEvidence(
  report: Report,
  policy: GradingPolicy,
  dates: Map<string, number>,
  end: number,
) {
  const events = index(report, policy, dates, end)
  const settings = report.reporting ?? defaults.reporting
  const securityTags = new Set(settings.riskTags)
  const docs = new Set(policy.documentationTags)
  return (c: Commit) => {
    const facts = events.get(c.id) ?? {}
    const files = c.files.filter((f) => f.role === 'source' && !f.binary)
    const source = files.length > 0
    return {
      safety: safety(c, source, facts.safety),
      verification: { possible: source, ...facts.verification },
      maintainability: growth(files, settings.functionComplexity),
      security: {
        possible: tagged(c, securityTags) || Boolean(facts.security),
        ...facts.security,
      },
      documentation: {
        possible: tagged(c, docs),
        flagged: !c.files.some(
          (f) => f.role === 'docs' && !f.binary && f.added > 0,
        ),
      },
    }
  }
}
