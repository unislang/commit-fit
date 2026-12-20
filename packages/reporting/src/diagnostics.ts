/** @file Turn measured changes into review questions with explicit evidence and verification criteria. */
import type {
  Commit,
  Evidence,
  Experiment,
  Reporting,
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
  task: Experiment['results'][number]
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
 * Keep behavior gaps and complexity changes tied to direct source evidence.
 * @param commits - Selected non-merge revisions.
 * @param policy - Analysis thresholds and generated path exclusions.
 * @returns Review questions from static evidence.
 */
function sourceChecks(commits: Commit[], policy: Reporting) {
  const results: Diagnostic[] = []
  const excluded = new Set(policy.outcomes?.artifactPaths)
  for (const c of commits) {
    if (c.parents.length !== 1) continue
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
    const shifted = c.files.filter(
      (file) =>
        !excluded.has(file.path) &&
        file.complexity &&
        file.complexity.delta >= 0 &&
        file.complexity.functions.some(
          (fn) =>
            fn.before >= policy.functionComplexity &&
            fn.after > 0 &&
            fn.delta < 0,
        ),
    )
    if (shifted.length)
      results.push(
        item(
          'Complexity displacement',
          [c.id],
          shifted
            .map((f) => f.path)
            .slice(0, 3)
            .join(', ') +
            ' · ' +
            String(shifted.length) +
            ' files with a simpler function and no net complexity reduction',
          'Review signal',
        ),
      )
  }
  return results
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
 * Flag growth in coverage accompanied by weaker checks.
 * @param m - Two comparable CI snapshots.
 * @param prefix - Original source label.
 * @param ids - Matching revision IDs.
 * @returns Test integrity observations.
 */
function testChecks(
  m: NonNullable<Evidence['measurements']>,
  prefix: string,
  ids: string[],
) {
  const results: Diagnostic[] = []
  const weaker =
    m.mutationScore && m.mutationScore.after < m.mutationScore.before
      ? m.mutationScore
      : null
  const coverage = m.coverage
  if (coverage && coverage.after > coverage.before) {
    const assertions = m.assertions
    if (weaker)
      results.push(
        item(
          'Test dilution',
          ids,
          prefix +
            transition('coverage %', coverage) +
            ' · ' +
            transition('mutation %', weaker),
          'Measured',
        ),
      )
    else if (assertions && assertions.after < assertions.before)
      results.push(
        item(
          'Test dilution',
          ids,
          prefix +
            transition('coverage %', coverage) +
            ' · ' +
            transition('assertions', assertions),
          'Review signal',
        ),
      )
  }

  return results
}

/**
 * Inspect architectural counters and verification coverage from a single provider.
 * @param m - Comparable before and after counters.
 * @param prefix - Original evidence label.
 * @param ids - Matching revisions.
 * @returns Counter changes meriting investigation.
 */
function structureChecks(
  m: NonNullable<Evidence['measurements']>,
  prefix: string,
  ids: string[],
) {
  const results: Diagnostic[] = []
  const layers = m.singleUseAbstractions
  if (layers && layers.after > layers.before)
    results.push(
      item(
        'Abstraction growth',
        ids,
        prefix + transition('single-use abstractions', layers),
        'Review signal',
      ),
    )
  for (const key of ['dependencyCycles', 'boundaryViolations'] as const) {
    const value = m[key]
    if (value && value.after > value.before)
      results.push(
        item(
          'Architectural erosion',
          ids,
          prefix +
            transition(
              key === 'dependencyCycles' ? 'cycles' : 'boundary violations',
              value,
            ),
          'Measured',
        ),
      )
  }
  const verified = m.verifiedBehaviors
  if (verified && verified.after < verified.before)
    results.push(
      item(
        'Verification debt',
        ids,
        prefix + transition('verified behaviors', verified),
        'Measured',
      ),
    )
  return results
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
 * Interpret independent CI and review measurements only when both readings exist.
 * @param events - Linked measurements from the selected scope.
 * @param statuses - Eligible measurement statuses for the configured producer.
 * @returns Diagnostics retaining the source and revision.
 */
function externalChecks(
  events: Evidence[],
  statuses: readonly string[] = acceptedQualityStatuses,
) {
  const accepted = new Set(statuses.map((s) => s.toLowerCase()))
  const results: Diagnostic[] = []
  for (const event of events) {
    const m = event.measurements
    if (
      !m ||
      event.kind !== 'quality' ||
      !accepted.has(event.status.toLowerCase())
    )
      continue
    const prefix = event.source + ' · ' + event.label + ' · '
    const ids = [event.commit]
    results.push(...testChecks(m, prefix, ids))
    results.push(...structureChecks(m, prefix, ids))
  }
  return results
}

/**
 * Detect repeated failures for one guidance variant using observed attempts.
 * @param run - One experiment and one task.
 * @returns Largest number of failed attempts with the same recorded failure.
 */
function repeated(run: TrialResult) {
  const counts = new Map<string, number>()
  let peak = 0
  for (const trial of run.task.trials) {
    if (trial.acceptance) continue
    const causes = new Set(trial.failures)
    if (
      trial.passed === false ||
      (run.task.oracle === 'exact-reference' && trial.referenceMatch < 1)
    )
      causes.add('Acceptance check failed')
    for (const failure of causes) {
      const key = trial.variant + '\0' + failure
      const count = (counts.get(key) ?? 0) + 1
      counts.set(key, count)
      peak = Math.max(peak, count)
    }
  }
  return peak
}

/**
 * Look for repeated edits to one slot in an unsuccessful attempt. The trace
 * contains only numeric file slots and whether each write changed the file.
 * @param run - Trial set for one task.
 * @param minimum - Write count required to flag a repeated correction.
 * @returns A bounded list of trace observations, one per failed run at most.
 */
function corrections(run: TrialResult, minimum: number) {
  const findings: Diagnostic[] = []
  for (const [index, trial] of run.task.trials.entries()) {
    if (trial.acceptance || !trial.writes) continue
    const counts = new Map<number, number>()
    for (const write of trial.writes) {
      const total = (counts.get(write.slot) ?? 0) + 1
      counts.set(write.slot, total)
      if (total < minimum) continue
      const writes = trial.writes.filter((w) => w.slot === write.slot)
      const unchanged = writes.filter((w) => !w.changed).length
      const label = [
        run.pr,
        run.task.id,
        trial.variant + ' attempt ' + String(index + 1),
      ].join(' · ')
      findings.push(
        item(
          'Repeated failed attempts',
          run.task.commits,
          label +
            ' · ' +
            String(writes.length) +
            ' writes to one file, ' +
            String(unchanged) +
            ' unchanged. Acceptance failed.',
          'Review signal',
        ),
      )
      break
    }
  }
  return findings
}

/**
 * Explain a trade-off only when one measured cost per accepted result fell.
 * @param rows - Classified trial measures with sample guards applied.
 * @param guard - Whether acceptance dropped.
 * @returns The resources moving in opposing directions, or null.
 */
function costShift(rows: TrialResult['outcomes']['rows'], guard: boolean) {
  const costs = rows.filter((r) => r.unit !== '%' && !r.paired)
  const improved = costs.filter(
    (r) => r.status === 'Above norm' || r.status === 'Trade-off',
  )
  const worse = costs.filter((r) => r.status === 'Below norm')
  if (improved.length && (worse.length || guard)) {
    const dropped = guard ? ['acceptance fell'] : []

    return improved
      .map((r) => r.name + ' fell')
      .concat(
        worse.map((r) => r.name + ' rose'),
        dropped,
      )
      .join(' · ')
  }
  return null
}
/**
 * Compare costs only at the configured trial minimum. Repeated failure messages
 * suggest a possible correction loop without attributing it to a specific tool.
 * @param runs - Distinct task projections.
 * @param minimumWrites - Consecutive or interleaved writes to the same file.
 * @returns Evidence of inconsistent claims, repeated failures or mixed cost results.
 */
function agentChecks(runs: TrialResult[], minimumWrites: number) {
  const results: Diagnostic[] = []
  for (const run of runs) {
    const { rows, discrepancies, guard } = run.outcomes
    results.push(...corrections(run, minimumWrites))
    const ids = run.task.commits
    const label = run.pr + ' / ' + run.task.id + ' · '
    if (discrepancies.length)
      results.push(
        item(
          'Metric integrity',
          ids,
          label + 'unverified imported metrics · ' + discrepancies.join(', '),
          'Measured',
        ),
      )
    const failed = repeated(run)
    const minimum = rows[0]?.minimum
    if (minimum && failed >= minimum)
      results.push(
        item(
          'Repeated failed attempts',
          ids,
          label +
            String(failed) +
            ' failed runs share a failure or a rejected check within one variant',
          'Review signal',
        ),
      )
    const tradeoff = costShift(rows, guard)
    if (tradeoff)
      results.push(
        item('Efficiency displacement', ids, label + tradeoff, 'Measured'),
      )
  }
  return results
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
