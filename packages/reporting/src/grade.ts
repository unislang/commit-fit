/** @file Grade comparable repository windows using measured exposure and explicit evidence gates. */
import {
  gradingDefaults,
  type Commit,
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
const directions = new Map<number, 'Improved' | 'Declined'>([
  [1, 'Improved'],
  [-1, 'Declined'],
])
const core: Area[] = ['safety', 'verification', 'maintainability']
const letters = ['A', 'B', 'C'] as const satisfies readonly Grade[]
type Bucket = 'unmeasured' | 'measured' | 'flagged' | 'critical'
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
 * Name the evidence sets one observation belongs to.
 * @param observation - Evidence attached to an eligible revision.
 * @returns The unmeasured set alone, or the measured set with each adverse set that applies.
 */
function buckets(observation: Observation): Bucket[] {
  if (observation.flagged === undefined) return ['unmeasured']
  const adverse: [Bucket, boolean | undefined][] = [
    ['flagged', observation.flagged],
    ['critical', observation.critical],
  ]
  return ['measured', ...adverse.filter(([, on]) => on).map(([key]) => key)]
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
  for (const key of buckets(observation)) counts[key].push(id)
}

/**
 * Express flagged revisions as a percentage of measured ones.
 * @param counts - Evidence in one area.
 * @returns The adverse rate, or null when nothing was measured.
 */
function adverseRate(counts: Sample) {
  const n = counts.measured.length
  return n ? (100 * counts.flagged.length) / n : null
}

/**
 * Check the measured sample against the minimum count and share.
 * @param counts - Evidence in one area.
 * @param policy - Resolved grade settings.
 * @returns Whether the sample is large and broad enough to grade.
 */
function sufficientSample(counts: Sample, policy: GradingPolicy) {
  const n = counts.measured.length
  return (
    n >= policy.minimumChanges &&
    counts.possible > 0 &&
    n / counts.possible >= policy.minimumShare
  )
}

/**
 * Find the first inclusive percentage limit that a rate satisfies.
 * @param rate - Adverse rate of a sufficient sample.
 * @param policy - Resolved grade settings.
 * @returns The matching letter, or D beyond the last limit.
 */
function letter(rate: number, policy: GradingPolicy): Grade {
  return letters[policy.maximumRates.findIndex((limit) => rate <= limit)] ?? 'D'
}

/**
 * Apply inclusive percentage limits, with confirmed critical failures taking precedence.
 * @param counts - Evidence in one area.
 * @param rate - Adverse rate of a sufficient sample, or null to abstain.
 * @param policy - Resolved grade settings.
 * @returns A letter or an explicit abstention.
 */
function areaGrade(
  counts: Sample,
  rate: number | null,
  policy: GradingPolicy,
): Grade {
  if (counts.critical.length) return 'F'
  if (rate === null) return 'Unrated'
  return letter(rate, policy)
}

/**
 * Apply inclusive percentage limits after validating sample count and share.
 * @param counts - Evidence in one area.
 * @param policy - Resolved grade settings.
 * @returns Evidence, adverse rate and letter or explicit abstention.
 */
function assess(counts: Sample, policy: GradingPolicy) {
  const rate = adverseRate(counts)
  const sufficient = sufficientSample(counts, policy)
  const grade = areaGrade(counts, sufficient ? rate : null, policy)
  return { ...counts, rate, grade, sufficient }
}
type Results = Record<Area, ReturnType<typeof assess>>

/**
 * Order rated areas from the weakest grade and highest adverse rate.
 * @param areas - Independent dimension scores.
 * @returns Rated area keys, worst first.
 */
function ratedAreas(areas: Results) {
  return gradeAreas
    .filter((key) => areas[key].grade !== 'Unrated')
    .sort(
      (a, b) =>
        ranks.indexOf(areas[b].grade) - ranks.indexOf(areas[a].grade) ||
        Number(areas[b].rate) - Number(areas[a].rate),
    )
}

/**
 * Pick the overall letter, with critical failures taking precedence over abstention.
 * @param areas - Independent dimension scores.
 * @param critical - Revisions with confirmed critical failures.
 * @param rated - Supported areas, worst first, or none when the result is unavailable.
 * @returns The weakest supported grade, a failure or an abstention.
 */
function overallGrade(
  areas: Results,
  critical: string[],
  rated: Area[],
): Grade {
  if (critical.length) return 'F'
  const worst = rated[0]
  return worst ? areas[worst].grade : 'Unrated'
}

/**
 * Decide whether the evidence can support an overall letter.
 * @param incomplete - Whether the history was sampled or shallow.
 * @param missing - Core areas without a sufficient sample.
 * @param rated - Areas that received a letter.
 * @returns Whether the overall grade must abstain.
 */
function unsupported(incomplete: boolean, missing: Area[], rated: Area[]) {
  return incomplete || missing.length > 0 || rated.length === 0
}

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
  const rated = ratedAreas(areas)
  const unavailable = unsupported(incomplete, missing, rated)
  const grade = overallGrade(areas, critical, unavailable ? [] : rated)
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
 * Check that a revision has one parent and a usable diff.
 * @param c - Scanned revision.
 * @returns Whether the revision can be compared with its parent.
 */
function comparable(c: Commit) {
  return c.parents.length === 1 && !c.baseline && !c.diffUnavailable
}

/**
 * Read the commit time, falling back to the author date.
 * @param c - Scanned revision.
 * @returns Milliseconds since the epoch, or NaN for an invalid date.
 */
function committed(c: Commit) {
  return Date.parse(c.committedAt ?? c.date)
}

/**
 * Collect comparable changes in a half-open elapsed-time interval.
 * @param report - Validated snapshot.
 * @param start - Exclusive start in milliseconds.
 * @param end - Inclusive cutoff in milliseconds.
 * @returns Unique commit IDs with valid timestamps.
 */
function timestamps(report: Report, start: number, end: number) {
  const dated = report.commits
    .filter(comparable)
    .map((c): [string, number] => [c.id, committed(c)])
  return new Map(dated.filter(([, date]) => date > start && date <= end))
}

/**
 * Record exceptional failures as measured, flagged and critical.
 * @param counts - Private accumulator for the affected area.
 * @param ids - Revisions linked to a critical event.
 */
function recordFailures(counts: Sample, ids: Iterable<string>) {
  for (const id of ids)
    record(counts, id, { possible: true, flagged: true, critical: true })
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
  recordFailures(samples.safety, failures.safety)
  recordFailures(samples.security, failures.security)
  for (const c of report.commits.filter((c) => dates.delete(c.id))) {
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
 * Detect an area that is rated in only one of two periods.
 * @param current - Latest assessment.
 * @param previous - Immediately preceding window.
 * @returns Whether the set of rated areas differs.
 */
function scopeChanged(current: GradePeriod, previous: GradePeriod) {
  return gradeAreas.some(
    (k) =>
      (previous.areas[k].grade === 'Unrated') !==
      (current.areas[k].grade === 'Unrated'),
  )
}

/**
 * Require usable confidence and the same rated areas in both periods.
 * @param current - Latest assessment.
 * @param previous - Immediately preceding window.
 * @returns Whether the two grades can be compared.
 */
function comparablePeriods(current: GradePeriod, previous: GradePeriod) {
  return (
    current.confidence !== 'Low' &&
    previous.confidence !== 'Low' &&
    !scopeChanged(current, previous)
  )
}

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
  if (!comparablePeriods(current, previous)) return 'No comparison'
  const delta = ranks.indexOf(previous.grade) - ranks.indexOf(current.grade)
  return directions.get(Math.sign(delta)) ?? 'Steady'
}

/**
 * Detect a sampled, shallow or partly unreadable history.
 * @param report - Unfiltered report.
 * @returns Whether the scan cannot support an overall grade.
 */
function incompleteScan(report: Report) {
  return (
    Boolean(report.activity?.limited) ||
    report.commits.some((c) => Boolean(c.diffUnavailable))
  )
}

/**
 * Grade the full repository at report generation time under one versioned policy.
 * @param report - Unfiltered report and exact revision evidence.
 * @returns Adjacent comparable grades, movement, settings and the IDs behind every rate.
 */
export function repositoryGrade(report: Report) {
  const policy = report.reporting?.grading ?? gradingDefaults
  const end = Date.parse(report.generated)
  const incomplete = incompleteScan(report)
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
