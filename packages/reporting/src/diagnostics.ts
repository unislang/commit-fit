/** @file Turn measured changes into review questions with explicit evidence and verification criteria. */
import type { Outcome } from './outcome-metrics.js'
import type {
  Commit,
  Complexity,
  Evidence,
  Reporting,
  TaskResult,
  TrialRecord,
  QualityMeasurements,
  Writes,
} from '@commit-fit/domain'
import type { replayOutcomes } from './replay-outcomes.js'

const guidance = {
  'Complexity displacement': [
    'Check extracted helpers for moved branches.',
    'Reduce total file complexity while keeping the same behavior checks.',
  ],
  'Metric integrity': [
    'Inspect trial pairing, measurement coverage and the original claims.',
    'Recompute the same summary from the same measured paths and accepted rounds.',
  ],
  'Test dilution': [
    'Review removed assertions, skipped checks and weaker fixtures.',
    'Run a frozen behavior suite and recover the previous mutation score.',
  ],
  'Abstraction growth': [
    'Check whether the new layers have independent consumers.',
    'Remove unnecessary indirection or demonstrate reuse by another consumer.',
  ],
  'Repeated failed attempts': [
    'Inspect repeated failures for an unchanged plan or a missing tool.',
    'Reproduce the task under the same budget and obtain a passing result.',
  ],
  'Verification debt': [
    'Link existing coverage or add a behavioral regression test.',
    'Demonstrate a test that fails before the fix and passes afterward.',
  ],
  'Efficiency displacement': [
    'Check which operations grew as another resource cost fell.',
    'Maintain acceptance and compare all costs per pass in a matched rerun.',
  ],
  'Architectural erosion': [
    'Inspect the new dependency edges and module responsibilities.',
    'Restore the earlier boundary and cycle counts or record a reviewed exception.',
  ],
} as const
type Family = keyof typeof guidance
type Confidence = 'Measured' | 'Review signal'
type TrialResult = {
  pr: string
  task: TaskResult
  outcomes: ReturnType<typeof replayOutcomes>
}

/**
 * Attach actionable follow-up and keep a direct route to source revisions.
 * @param family - Diagnostic category.
 * @param ids - Relevant revisions.
 * @param evidence - Specific observed change.
 * @param confidence - Strength of the observation, independent of causal attribution.
 * @returns An auditable, serializable review item.
 */
function item(
  family: Family,
  ids: string[],
  evidence: string,
  confidence: Confidence,
) {
  const [action, verify] = guidance[family]
  return { family, ids, evidence, confidence, action, verify }
}
/** One review signal with supporting revision IDs, confidence and a suggested verification step. */
export interface Diagnostic {
  family: Family
  ids: string[]
  evidence: string
  confidence: Confidence
  action: string
  verify: string
}

/**
 * Translate explicit verification findings into follow-up actions.
 * @param c - One non-merge change.
 * @returns Rule-backed review signals.
 */
function ruleChecks(c: Commit) {
  const results: Diagnostic[] = []
  const rules = new Set(c.findings.map((f) => f.rule))
  if (rules.has('Test gap'))
    results.push(
      item(
        'Verification debt',
        [c.id],
        c.title + ' · production change with no corresponding test path',
        'Review signal',
      ),
    )
  if (rules.has('Disabled checks'))
    results.push(
      item(
        'Test dilution',
        [c.id],
        c.title + ' · disabled check detected',
        'Review signal',
      ),
    )

  return results
}
/**
 * Detect a file whose function got simpler while its total complexity did not fall.
 * @param score - Measured complexity of one changed file, if any.
 * @param threshold - Inclusive function complexity review threshold.
 * @returns Whether a reviewed function shrank with no net reduction.
 */
function displaced(score: Complexity | undefined, threshold: number) {
  return (
    score !== undefined &&
    score.delta >= 0 &&
    score.functions.some(
      (fn) => fn.before >= threshold && fn.after > 0 && fn.delta < 0,
    )
  )
}

/**
 * Report source files that moved complexity instead of removing it.
 * @param c - One single-parent change.
 * @param excluded - Generated paths left out of review.
 * @param threshold - Inclusive function complexity review threshold.
 * @returns At most one review signal naming the first affected paths.
 */
function displacementChecks(
  c: Commit,
  excluded: ReadonlySet<string>,
  threshold: number,
) {
  const shifted = c.files.filter(
    (file) => !excluded.has(file.path) && displaced(file.complexity, threshold),
  )
  if (!shifted.length) return []
  const paths = shifted
    .slice(0, 3)
    .map((f) => f.path)
    .join(', ')
  return [
    item(
      'Complexity displacement',
      [c.id],
      `${paths} · ${String(shifted.length)} files with a simpler function and no net complexity reduction`,
      'Review signal',
    ),
  ]
}

/**
 * Keep behavior gaps and complexity changes tied to direct source evidence.
 * @param commits - Selected non-merge revisions.
 * @param policy - Analysis thresholds and generated path exclusions.
 * @returns Review questions from static evidence.
 */
function sourceChecks(commits: Commit[], policy: Reporting) {
  const excluded = new Set(policy.outcomes?.artifactPaths)
  return commits
    .filter((c) => c.parents.length === 1)
    .flatMap((c): Diagnostic[] => [
      ...ruleChecks(c),
      ...displacementChecks(c, excluded, policy.functionComplexity),
    ])
}

type Counts = { before: number; after: number }
/**
 * Report comparable before and after measurements without guessing missing values.
 * @param name - Label including measurement unit.
 * @param values - Prior and current readings.
 * @returns A compact transition.
 */
function transition(name: string, values: Counts) {
  return name + ' ' + String(values.before) + ' → ' + String(values.after)
}

/**
 * Describe a reading only when it fell.
 * @param name - Label including measurement unit.
 * @param values - Prior and current readings, if both exist.
 * @returns The transition for a decline, or nothing.
 */
function decline(name: string, values: Counts | undefined) {
  return values && values.after < values.before
    ? [transition(name, values)]
    : []
}

/**
 * Flag growth in coverage accompanied by weaker checks.
 * @param m - Two comparable CI snapshots.
 * @param prefix - Original source label.
 * @param ids - Matching revision IDs.
 * @returns Test integrity observations.
 */
function testChecks(m: QualityMeasurements, prefix: string, ids: string[]) {
  const { coverage, mutationScore, assertions } = m
  if (!coverage || coverage.after <= coverage.before) return []
  const lead = `${prefix}${transition('coverage %', coverage)} · `
  return [
    ...decline('mutation %', mutationScore).map((text) =>
      item('Test dilution', ids, `${lead}${text}`, 'Measured'),
    ),
    ...decline('assertions', assertions).map((text) =>
      item('Test dilution', ids, `${lead}${text}`, 'Review signal'),
    ),
  ].slice(0, 1)
}
const counters = [
  [
    'singleUseAbstractions',
    'single-use abstractions',
    'Abstraction growth',
    'Review signal',
  ],
  ['dependencyCycles', 'cycles', 'Architectural erosion', 'Measured'],
  [
    'boundaryViolations',
    'boundary violations',
    'Architectural erosion',
    'Measured',
  ],
  ['verifiedBehaviors', 'verified behaviors', 'Verification debt', 'Measured'],
] as const
/**
 * Decide whether a counter moved in its unfavorable direction.
 * @param key - Counter name, where only verified behaviors should rise.
 * @param value - Prior and current readings.
 * @returns Whether the change merits investigation.
 */
function worsened(key: string, value: Counts) {
  return key === 'verifiedBehaviors'
    ? value.after < value.before
    : value.after > value.before
}

/**
 * Inspect architectural counters and verification coverage from a single provider.
 * @param m - Comparable before and after counters.
 * @param prefix - Original evidence label.
 * @param ids - Matching revisions.
 * @returns Counter changes meriting investigation.
 */
function structureChecks(
  m: QualityMeasurements,
  prefix: string,
  ids: string[],
) {
  return counters.flatMap(([key, label, family, confidence]) => {
    const value = m[key]
    if (!value || !worsened(key, value)) return []
    return [
      item(family, ids, `${prefix}${transition(label, value)}`, confidence),
    ]
  })
}
export const acceptedQualityStatuses = [
  'verified',
  'completed',
  'passed',
  'ok',
  'success',
  'succeeded',
] as const
/**
 * Interpret the measurements one quality event supplies.
 * @param event - Accepted quality record.
 * @returns Test and structure diagnostics, or nothing without measurements.
 */
function measuredChecks(event: Evidence) {
  const m = event.measurements
  if (!m) return []
  const prefix = event.source + ' · ' + event.label + ' · '
  const ids = [event.commit]
  return [...testChecks(m, prefix, ids), ...structureChecks(m, prefix, ids)]
}

/**
 * Select quality events whose status counts as an accepted measurement.
 * @param events - Linked evidence in recorded order.
 * @param statuses - Eligible measurement statuses for the configured producer, compared without regard to case.
 * @returns Accepted quality events in recorded order.
 */
export function acceptedQuality(
  events: readonly Evidence[],
  statuses: readonly string[] = acceptedQualityStatuses,
) {
  const accepted = new Set(statuses.map((s) => s.toLowerCase()))
  return events.filter(
    (event) =>
      event.kind === 'quality' && accepted.has(event.status.toLowerCase()),
  )
}

/**
 * Interpret independent CI and review measurements only when both readings exist.
 * @param events - Linked measurements from the selected scope.
 * @param statuses - Eligible measurement statuses for the configured producer.
 * @returns Diagnostics retaining the source and revision.
 */
function externalChecks(events: Evidence[], statuses?: readonly string[]) {
  return acceptedQuality(events, statuses).flatMap(measuredChecks)
}

/**
 * Decide whether a failed trial was rejected by the task's acceptance rule.
 * @param task - Task naming the oracle that scores its trials.
 * @param trial - One unaccepted attempt.
 * @returns Whether the check failed or the exact reference was missed.
 */
function rejected(task: TaskResult, trial: TrialRecord) {
  return (
    trial.passed === false ||
    (task.oracle === 'exact-reference' && trial.referenceMatch < 1)
  )
}

/**
 * Name each distinct failure of one attempt within its guidance variant.
 * @param task - Task naming the oracle that scores its trials.
 * @param trial - One unaccepted attempt.
 * @returns Keys combining the variant with each recorded or implied failure.
 */
function failureKeys(task: TaskResult, trial: TrialRecord) {
  const causes = new Set(trial.failures)
  if (rejected(task, trial)) causes.add('Acceptance check failed')
  return [...causes].map((failure) => trial.variant + '\0' + failure)
}

/**
 * Detect repeated failures for one guidance variant using observed attempts.
 * @param run - One experiment and one task.
 * @returns Largest number of failed attempts with the same recorded failure.
 */
function repeated(run: TrialResult) {
  const counts = new Map<string, number>()
  const keys = run.task.trials
    .filter((trial) => !trial.acceptance)
    .flatMap((trial) => failureKeys(run.task, trial))
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1)
  return Math.max(0, ...counts.values())
}

/**
 * Find the first file slot written often enough to suggest a correction loop.
 * @param writes - Ordered write trace of one attempt.
 * @param minimum - Write count required to flag a repeated correction.
 * @returns The slot that first reached the count, if any.
 */
function repeatedSlot(writes: Writes, minimum: number) {
  const counts = new Map<number, number>()
  return writes.find((write) => {
    const total = (counts.get(write.slot) ?? 0) + 1
    counts.set(write.slot, total)
    return total >= minimum
  })?.slot
}

/**
 * Read the write trace of an unsuccessful attempt.
 * @param trial - One attempt with an optional trace.
 * @returns Recorded writes, empty for accepted or untraced attempts.
 */
function failedWrites(trial: TrialRecord) {
  return trial.acceptance ? [] : (trial.writes ?? [])
}

/**
 * Report repeated edits to one slot in a single unsuccessful attempt.
 * @param run - Trial set for one task.
 * @param trial - One attempt with an optional trace.
 * @param index - Position of the attempt within the task.
 * @param minimum - Write count required to flag a repeated correction.
 * @returns At most one trace observation.
 */
function correction(
  run: TrialResult,
  trial: TrialRecord,
  index: number,
  minimum: number,
) {
  const trace = failedWrites(trial)
  const slot = repeatedSlot(trace, minimum)
  if (slot === undefined) return []
  const writes = trace.filter((w) => w.slot === slot)
  const unchanged = writes.filter((w) => !w.changed).length
  const label = [
    run.pr,
    run.task.id,
    trial.variant + ' attempt ' + String(index + 1),
  ].join(' · ')
  return [
    item(
      'Repeated failed attempts',
      run.task.commits,
      `${label} · ${String(writes.length)} writes to one file, ${String(unchanged)} unchanged. Acceptance failed.`,
      'Review signal',
    ),
  ]
}

/**
 * Look for repeated edits to one slot in an unsuccessful attempt. The trace
 * contains only numeric file slots and whether each write changed the file.
 * @param run - Trial set for one task.
 * @param minimum - Write count required to flag a repeated correction.
 * @returns A bounded list of trace observations, one per failed run at most.
 */
function corrections(run: TrialResult, minimum: number) {
  return run.task.trials.flatMap((trial, index) =>
    correction(run, trial, index, minimum),
  )
}

/**
 * Keep a value only when its condition holds.
 * @param condition - Whether the value applies.
 * @param value - Deferred value.
 * @returns The value alone, or nothing.
 */
function when<T>(condition: boolean, value: () => T): T[] {
  return condition ? [value()] : []
}

/**
 * Explain a trade-off only when one measured cost per accepted result fell.
 * @param rows - Classified trial measures with sample guards applied.
 * @param guard - Whether acceptance dropped.
 * @returns The resources moving in opposing directions, or nothing.
 */
function costShift(rows: Outcome[], guard: boolean) {
  const costs = rows.filter((r) => r.unit !== '%' && !r.paired)
  const improved = costs
    .filter((r) => r.status === 'Above norm' || r.status === 'Trade-off')
    .map((r) => r.name + ' fell')
  const opposing = costs
    .filter((r) => r.status === 'Below norm')
    .map((r) => r.name + ' rose')
    .concat(when(guard, () => 'acceptance fell'))
  return when(improved.length > 0 && opposing.length > 0, () =>
    improved.concat(opposing).join(' · '),
  )
}

/**
 * Read the trial minimum that makes repeated failures reportable.
 * @param rows - Classified trial measures carrying the configured minimum.
 * @returns The minimum, or infinity when none is configured.
 */
function failureMinimum(rows: Outcome[]) {
  return rows[0]?.minimum || Infinity
}

/**
 * Report imported metrics, repeated failures and cost trade-offs for one task.
 * @param run - One experiment and one task.
 * @returns Evidence of inconsistent claims, repeated failures or mixed cost results.
 */
function outcomeChecks(run: TrialResult) {
  const { rows, discrepancies, guard } = run.outcomes
  const ids = run.task.commits
  const label = run.pr + ' / ' + run.task.id + ' · '
  const failed = repeated(run)
  return [
    ...when(discrepancies.length > 0, () =>
      item(
        'Metric integrity',
        ids,
        label + 'unverified imported metrics · ' + discrepancies.join(', '),
        'Measured',
      ),
    ),
    ...when(failed >= failureMinimum(rows), () =>
      item(
        'Repeated failed attempts',
        ids,
        `${label}${String(failed)} failed runs share a failure or a rejected check within one variant`,
        'Review signal',
      ),
    ),
    ...costShift(rows, guard).map((tradeoff) =>
      item('Efficiency displacement', ids, label + tradeoff, 'Measured'),
    ),
  ]
}

/**
 * Compare costs only at the configured trial minimum. Repeated failure messages
 * suggest a possible correction loop without attributing it to a specific tool.
 * @param runs - Distinct task projections.
 * @param minimumWrites - Consecutive or interleaved writes to the same file.
 * @returns Evidence of inconsistent claims, repeated failures or mixed cost results.
 */
function agentChecks(runs: TrialResult[], minimumWrites: number) {
  return runs.flatMap((run): Diagnostic[] => [
    ...corrections(run, minimumWrites),
    ...outcomeChecks(run),
  ])
}

/**
 * Evaluate review signals against the active scope without deriving agent identity from Git.
 * @param commits - Non-merge commits in view.
 * @param events - Selected independent evidence records.
 * @param runs - Recalculated matched replay tasks.
 * @param policy - Comparison policy.
 * @returns Detailed signals with independent verification guidance.
 */
export function diagnostics(
  commits: Commit[],
  events: Evidence[],
  runs: TrialResult[],
  policy: Reporting,
) {
  return [
    ...agentChecks(runs, policy.outcomes?.minimumWrites ?? 3),
    ...externalChecks(events, policy.qualityStatuses),
    ...sourceChecks(commits, policy),
  ]
}
