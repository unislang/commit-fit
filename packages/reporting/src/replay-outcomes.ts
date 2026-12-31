/** @file Compare one guidance experiment at a time, charging failures to accepted work. */

import {
  verifyPairs,
  type TaskResult,
  type TrialRecord,
} from '@commit-fit/domain'
import { assess, type Metric, type Outcome } from './outcome-metrics.js'

/**
 * Express a part as a percentage of its whole, keeping an empty whole unavailable.
 * @param part - Counted subset.
 * @param whole - Size of the population.
 * @returns Percentage or null without a population.
 */
function share(part: number, whole: number) {
  return whole ? (100 * part) / whole : null
}

/**
 * Summarize all attempts of one variant, including failed attempts in resource totals.
 * @param attempts - Trials for the same task, model, guidance and acceptance check.
 * @returns Pass counts, costs per successful attempt and failed work share.
 */
function usage(attempts: TrialRecord[]) {
  const accepted = attempts.filter((t) => t.acceptance === 1).length
  const calls = attempts.reduce((n, t) => n + t.toolCalls, 0)
  const failed = attempts.reduce(
    (n, t) => n + (t.acceptance ? 0 : t.toolCalls),
    0,
  )
  /**
   * Charge every recorded unit to a successful outcome or mark the reading unavailable.
   * @param key - Numeric cost field.
   * @returns Resource use per pass or null for partial data or no successes.
   */
  function cost(key: 'tokens' | 'toolCalls' | 'modelCalls' | 'elapsedMs') {
    if (!accepted || attempts.some((t) => t[key] === null)) return null
    return attempts.reduce((n, t) => n + Number(t[key]), 0) / accepted
  }
  return {
    attempts: attempts.length,
    accepted,
    pass: share(accepted, attempts.length),
    tokens: cost('tokens'),
    model: cost('modelCalls'),
    tools: cost('toolCalls'),
    time: cost('elapsedMs'),
    waste: share(failed, calls),
    coverage: share(
      attempts.filter((t) => t.tokens !== null).length,
      attempts.length,
    ),
  }
}
const measures = {
  pass: {
    name: 'Acceptance',
    unit: '%',
    higherIsBetter: true,
    action:
      'Verify that both variants face the same independent tests. Inspect any lost passes first.',
  },
  tokens: {
    name: 'Tokens per pass',
    unit: 'tokens',
    action:
      'Count failed attempts too. Inspect repeated context and oversized tool responses.',
  },
  model: {
    name: 'Model calls per pass',
    unit: 'calls',
    action: 'Look for repeated planning, retries and avoidable handoffs.',
  },
  tools: {
    name: 'Tool calls per pass',
    unit: 'calls',
    action:
      'Check whether repeated searches and validation runs produced new evidence.',
  },
  time: {
    name: 'Time per pass',
    unit: 'ms',
    action:
      'Separate model latency, environment setup and test time in the trace.',
  },
  waste: {
    name: 'Tool calls in failed runs',
    unit: '%',
    action: 'Review the first failing action before tightening tool budgets.',
  },
  coverage: {
    name: 'Token reporting coverage',
    unit: '%',
    higherIsBetter: true,
    action:
      'Missing usage makes token savings unavailable. Check provider instrumentation.',
  },
} satisfies Record<
  Exclude<keyof ReturnType<typeof usage>, 'attempts' | 'accepted'>,
  Metric
>

type Usage = ReturnType<typeof usage>
type CostKey = keyof typeof measures
type Comparison = {
  baseline: Usage
  candidate: Usage
  samples: number
  minimum: number
  guard: boolean
  noPasses: boolean
}
type PairSummary = { metric: string; medianSaved: number | null; pairs: number }
const costs = [
  'tokens',
  'model',
  'tools',
  'time',
  'waste',
  'coverage',
] as const satisfies readonly CostKey[]

/**
 * Detect a measured value that fell under its reference.
 * @param current - Candidate reading, null when unavailable.
 * @param reference - Baseline reading, null when unavailable.
 * @returns Whether both readings exist and the candidate is lower.
 */
function lower(current: number | null, reference: number | null) {
  return current !== null && reference !== null && current < reference
}

/**
 * Summarize both variants of one task and the conditions that qualify its results.
 * @param task - Imported task with both variants.
 * @param minimum - Minimum attempts per variant for a directional comparison.
 * @returns Variant usage, shared sample size and acceptance guards.
 */
function compareVariants(task: TaskResult, minimum: number): Comparison {
  const baseline = usage(task.trials.filter((t) => t.variant === 'baseline'))
  const candidate = usage(task.trials.filter((t) => t.variant === 'candidate'))
  const samples = Math.min(baseline.attempts, candidate.attempts)
  return {
    baseline,
    candidate,
    samples,
    minimum,
    guard: samples >= minimum && lower(candidate.pass, baseline.pass),
    noPasses: baseline.pass === 0 && candidate.pass === 0,
  }
}

/**
 * Assess one aggregate measure of the candidate against the baseline reading.
 * @param key - Measure to compare.
 * @param compared - Usage of both variants with their guards.
 * @returns Direction-aware outcome for the measure.
 */
function costRow(key: CostKey, compared: Comparison) {
  const reference = compared.baseline[key]
  return assess(
    measures[key],
    {
      current: compared.candidate[key],
      reference,
      low: reference,
      high: reference,
      samples: compared.samples,
      minimum: compared.minimum,
    },
    compared.guard,
  )
}

/**
 * Assess acceptance, marking a sufficient comparison without any pass as below the norm.
 * @param compared - Usage of both variants with their guards.
 * @returns Acceptance outcome.
 */
function passRow(compared: Comparison): Outcome {
  const row = costRow('pass', compared)
  return compared.noPasses && compared.samples >= compared.minimum
    ? { ...row, status: 'Below norm' }
    : row
}

/**
 * Assess the median complexity saved on accepted, comparable pairs.
 * @param summary - Reconstructed paired summaries per metric.
 * @param compared - Usage of both variants with their guards.
 * @returns Paired complexity outcome.
 */
function complexityRow(summary: readonly PairSummary[], compared: Comparison) {
  const complexity = summary.find((s) => s.metric === 'complexity') ?? {
    medianSaved: null,
    pairs: 0,
  }
  return assess(
    {
      name: 'Paired complexity saved',
      paired: true,
      unit: 'CC',
      higherIsBetter: true,
      action:
        'Median reduction on accepted pairs with comparable measured paths. Inspect moved branches.',
    },
    {
      current: complexity.medianSaved,
      reference: 0,
      low: 0,
      high: 0,
      samples: complexity.pairs,
      minimum: compared.minimum,
    },
    compared.guard,
  )
}

/**
 * Compare attempts within one task, holding the task and its oracle fixed.
 * @param task - Imported task with both variants.
 * @param minimum - Minimum attempts per variant for a directional comparison.
 * @returns Aggregate cost and acceptance observations plus paired complexity evidence.
 */
export function replayOutcomes(task: TaskResult, minimum: number) {
  const compared = compareVariants(task, minimum)
  const reportedOnly =
    task.oracle === 'docker' &&
    task.trials.some((t) => t.acceptance === 1 && t.passed === undefined)
  const { summary, discrepancies } = verifyPairs(task)
  const rows: Outcome[] = [
    passRow(compared),
    ...costs.map((key) => costRow(key, compared)),
    complexityRow(summary, compared),
  ]
  return {
    baseline: compared.baseline,
    candidate: compared.candidate,
    rows,
    guard: compared.guard,
    noPasses: compared.noPasses,
    reportedOnly,
    summary,
    discrepancies,
  }
}
/** Paired cost and acceptance assessment of one replay task. */
export type ReplayOutcomes = ReturnType<typeof replayOutcomes>
