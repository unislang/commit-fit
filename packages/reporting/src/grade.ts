/** @file Grade comparable repository windows using measured exposure and explicit evidence gates. */
import {
  gradingDefaults,
  type GradingPolicy,
  type Report,
} from '@commit-fit/domain'
import {
  gradeEvidence,
  lateFailures,
  type Observation,
} from './grade-evidence.js'

export const gradeLabels = {
  safety: 'Change safety',
  verification: 'Verification',
  maintainability: 'Maintainability',
  security: 'Security controls',
  documentation: 'Documentation',
}
export type Area = keyof typeof gradeLabels
export const gradeAreas = [
  'safety',
  'verification',
  'maintainability',
  'security',
  'documentation',
] as const satisfies readonly Area[]
export type Grade = 'A' | 'B' | 'C' | 'D' | 'F' | 'Unrated'
const ranks = [
  'A',
  'B',
  'C',
  'D',
  'F',
  'Unrated',
] as const satisfies readonly Grade[]
const core: Area[] = ['safety', 'verification', 'maintainability']
type Sample = {
  possible: number
  unmeasured: string[]
  measured: string[]
  flagged: string[]
  critical: string[]
}

/**
 * Keep separate measured, missing and adverse evidence sets per dimension.
 * @returns A fresh accumulator owned by one window.
 */
function sample(): Sample {
  return {
    possible: 0,
    unmeasured: [],
    measured: [],
    flagged: [],
    critical: [],
  }
}

/**
 * Count each eligible revision once, keeping unmeasured revisions out of the observed rate.
 * @param counts - Private window accumulator.
 * @param id - Eligible revision.
 * @param observation - Evidence attached to the revision.
 */
function record(counts: Sample, id: string, observation: Observation) {
  if (!observation.possible) return
  counts.possible++
  if (observation.flagged === undefined) {
    counts.unmeasured.push(id)
    return
  }
  counts.measured.push(id)
  if (observation.flagged) counts.flagged.push(id)
  if (observation.critical) counts.critical.push(id)
}

/**
 * Apply inclusive percentage limits after validating sample count and share.
 * @param counts - Evidence in one area.
 * @param policy - Resolved grade settings.
 * @returns Evidence, adverse rate and letter or explicit abstention.
 */
function assess(counts: Sample, policy: GradingPolicy) {
  const n = counts.measured.length
  const rate = n ? (100 * counts.flagged.length) / n : null
  const [a, b, c] = policy.maximumRates
  const sufficient =
    n >= policy.minimumChanges &&
    counts.possible > 0 &&
    n / counts.possible >= policy.minimumShare
  let grade: Grade = 'Unrated'
  if (counts.critical.length) grade = 'F'
  else if (rate !== null && sufficient)
    grade = rate <= a ? 'A' : rate <= b ? 'B' : rate <= c ? 'C' : 'D'
  return { ...counts, rate, grade, sufficient }
}
type Results = Record<Area, ReturnType<typeof assess>>

/**
 * Select the weakest supported result without allowing high scores to mask critical failures.
 * @param areas - Independent dimension scores.
 * @param incomplete - Whether the history was sampled or shallow.
 * @returns Overall grade, confidence and up to two main drivers.
 */
function combine(areas: Results, incomplete: boolean) {
  const critical = [
    ...new Set(gradeAreas.flatMap((key) => areas[key].critical)),
  ]
  const missing = core.filter((key) => !areas[key].sufficient)
  const rated = gradeAreas
    .filter((key) => areas[key].grade !== 'Unrated')
    .sort(
      (a, b) =>
        ranks.indexOf(areas[b].grade) - ranks.indexOf(areas[a].grade) ||
        Number(areas[b].rate) - Number(areas[a].rate),
    )
  const worst = rated[0]
  const unavailable = incomplete || missing.length > 0 || !worst
  const grade = critical.length
    ? 'F'
    : unavailable
      ? 'Unrated'
      : areas[worst].grade
  const reasons =
    grade === 'Unrated'
      ? [...missing.slice(0, 1), ...rated, ...missing.slice(1)]
      : rated
  return {
    grade,
    critical,
    incomplete,
    confidence: confidence(areas, unavailable),
    reasons: reasons.slice(0, 2),
  }
}

/**
 * Describe evidence breadth separately from the overall letter.
 * @param areas - Dimension observations.
 * @param insufficient - Missing core evidence or an incomplete scan.
 * @returns A descriptive evidence tier.
 */
function confidence(
  areas: Results,
  insufficient: boolean,
): 'Low' | 'Moderate' | 'High' {
  if (insufficient) return 'Low'
  return gradeAreas.every(
    (k) =>
      areas[k].sufficient && areas[k].measured.length === areas[k].possible,
  )
    ? 'High'
    : 'Moderate'
}

/**
 * Collect comparable changes in a half-open elapsed-time interval.
 * @param report - Validated snapshot.
 * @param start - Exclusive start in milliseconds.
 * @param end - Inclusive cutoff in milliseconds.
 * @returns Unique commit IDs with valid timestamps.
 */
function timestamps(report: Report, start: number, end: number) {
  const dates = new Map<string, number>()
  for (const c of report.commits) {
    if (c.parents.length !== 1 || c.baseline || c.diffUnavailable) continue
    const date = Date.parse(c.committedAt ?? c.date)
    if (date > start && date <= end) dates.set(c.id, date)
  }
  return dates
}

/**
 * Collect direct and late evidence for each eligible revision once.
 * @param report - Full revision history.
 * @param policy - Active grading policy.
 * @param dates - Pending revision IDs and their timestamps, consumed by this call.
 * @param end - Inclusive window end.
 * @returns Evidence samples by dimension.
 */
function measureAreas(
  report: Report,
  policy: GradingPolicy,
  dates: Map<string, number>,
  end: number,
) {
  const observe = gradeEvidence(report, policy, dates, end)
  const samples = {
    safety: sample(),
    verification: sample(),
    maintainability: sample(),
    security: sample(),
    documentation: sample(),
  }
  const failures = lateFailures(report, policy, dates, end)
  for (const key of ['safety', 'security'] as const) {
    for (const id of failures[key])
      record(samples[key], id, {
        possible: true,
        flagged: true,
        critical: true,
      })
  }
  for (const c of report.commits) {
    if (!dates.delete(c.id)) continue
    const facts = observe(c)
    for (const key of gradeAreas) record(samples[key], c.id, facts[key])
  }

  return samples
}
/**
 * Build a dated assessment without retaining patches or contributor data.
 * @param report - Complete report independent of interactive filters.
 * @param policy - Current grading policy.
 * @param end - Inclusive end timestamp.
 * @param incomplete - Limited scan flag.
 * @returns Repo and dimension results for one period.
 */
function period(
  report: Report,
  policy: GradingPolicy,
  end: number,
  incomplete: boolean,
) {
  const start = end - policy.windowDays * 86400000
  const dates = timestamps(report, start, end)
  const changes = dates.size
  const samples = measureAreas(report, policy, dates, end)
  const areas: Results = {
    safety: assess(samples.safety, policy),
    verification: assess(samples.verification, policy),
    maintainability: assess(samples.maintainability, policy),
    security: assess(samples.security, policy),
    documentation: assess(samples.documentation, policy),
  }
  return {
    fromExclusive: Number.isFinite(start)
      ? new Date(start).toISOString()
      : null,
    through: Number.isFinite(end) ? new Date(end).toISOString() : null,
    changes,
    areas,
    ...combine(areas, incomplete),
  }
}
/** One dated assessment of the repository and its areas. */
export type GradePeriod = ReturnType<typeof period>

/**
 * Suppress apparent movement driven by a change of evidence scope.
 * @param current - Latest assessment.
 * @param previous - Immediately preceding window.
 * @returns Direction only when both assessments have the same rated areas.
 */
function movement(
  current: GradePeriod,
  previous: GradePeriod,
): 'No comparison' | 'Improved' | 'Declined' | 'Steady' {
  if (
    current.confidence === 'Low' ||
    previous.confidence === 'Low' ||
    gradeAreas.some(
      (k) =>
        (previous.areas[k].grade === 'Unrated') !==
        (current.areas[k].grade === 'Unrated'),
    )
  )
    return 'No comparison'
  const delta = ranks.indexOf(previous.grade) - ranks.indexOf(current.grade)
  return delta > 0 ? 'Improved' : delta < 0 ? 'Declined' : 'Steady'
}

/**
 * Grade the full repository at report generation time under one versioned policy.
 * @param report - Unfiltered report and exact revision evidence.
 * @returns Adjacent comparable grades, movement, settings and the IDs behind every rate.
 */
export function repositoryGrade(report: Report) {
  const policy = report.reporting?.grading ?? gradingDefaults
  const end = Date.parse(report.generated)
  const incomplete =
    Boolean(report.activity?.limited) ||
    report.commits.some((c) => Boolean(c.diffUnavailable))
  const current = period(report, policy, end, incomplete)
  const previous = period(
    report,
    policy,
    end - policy.windowDays * 86400000,
    incomplete,
  )
  return { policy, current, previous, movement: movement(current, previous) }
}
export type RepositoryGrade = ReturnType<typeof repositoryGrade>
