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
 * Interpret explicit external outcomes. Unrecognized statuses carry no evidence.
 * @param event - Validated event linked to a revision.
 * @param accepted - Allowed quality measurement statuses.
 * @param critical - Explicit incident and security failure statuses.
 * @returns Axis and outcome or no observation.
 */
function outcome(
  event: Evidence,
  accepted: Set<string>,
  critical: Set<string>,
): [keyof Measures, Result | undefined] | undefined {
  const status = event.status.toLowerCase()
  if (event.kind === 'quality' && accepted.has(status))
    return ['verification', verification(event)]
  if (
    event.kind === 'review' &&
    ['cleared', 'confirmed-defect'].includes(status)
  )
    return ['safety', { flagged: status === 'confirmed-defect' }]
  if (event.kind !== 'security' && event.kind !== 'incident') return
  const area = event.kind === 'incident' ? 'safety' : 'security'
  return [area, controlResult(status, critical)]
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
  if (!current[axis]?.flagged || next.critical) current[axis] = next
  byId.set(id, current)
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
  const accepted = new Set(
    (report.reporting?.qualityStatuses ?? acceptedQualityStatuses).map((v) =>
      v.toLowerCase(),
    ),
  )
  const critical = new Set(policy.criticalStatuses.map((v) => v.toLowerCase()))
  const byId = new Map<string, Measures>()
  for (const event of report.evidence ?? []) {
    if (!observable(event, dates, end)) continue
    const item = outcome(event, accepted, critical)
    if (!item?.[1]) continue
    retain(byId, event.commit, item[0], item[1])
  }
  return byId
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
  const critical = new Set(policy.criticalStatuses.map((v) => v.toLowerCase()))
  const events = (report.evidence ?? []).filter(
    (event) =>
      (event.kind === 'security' || event.kind === 'incident') &&
      critical.has(event.status.toLowerCase()) &&
      !dates.has(event.commit),
  )
  const failures = { security: new Set<string>(), safety: new Set<string>() }
  if (!events.length) return failures
  const scanned = new Map(
    report.commits.map((c) => [c.id, Date.parse(c.committedAt ?? c.date)]),
  )
  for (const event of events) {
    if (Date.parse(event.date) > start && observable(event, scanned, end))
      failures[event.kind === 'security' ? 'security' : 'safety'].add(
        event.commit,
      )
  }
  return failures
}

/**
 * Count growth at or above the configured function threshold, once per revision.
 * @param files - Production text files.
 * @param limit - Function complexity review level.
 * @returns An observation when at least one production file was measured.
 */
function growth(files: ChangedFile[], limit: number): Observation {
  let measured = false
  for (const file of files) {
    // The analyzer stores function deltas only. An empty list can be a stable measurement.
    if (!file.complexity) continue
    measured = true
    for (const fn of file.complexity.functions) {
      if (fn.after >= limit && fn.after > fn.before)
        return { possible: true, flagged: true }
    }
  }
  return { possible: files.length > 0, flagged: measured ? false : undefined }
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
  if (result?.flagged) return { possible: true, ...result }
  if (source && c.reviewed === 'full')
    return {
      possible: true,
      flagged: c.findings.some((f) => f.rule === 'DIFF defect signal'),
    }
  return { possible: source || Boolean(result), ...result }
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
    const documentation = c.tags?.some((tag) => docs.has(tag)) === true
    const sensitive = c.tags?.some((tag) => securityTags.has(tag)) === true
    return {
      safety: safety(c, source, facts.safety),
      verification: { possible: source, ...facts.verification },
      maintainability: growth(files, settings.functionComplexity),
      security: {
        possible: sensitive || Boolean(facts.security),
        ...facts.security,
      },
      documentation: {
        possible: documentation,
        flagged: !c.files.some(
          (f) => f.role === 'docs' && !f.binary && f.added > 0,
        ),
      },
    }
  }
}
