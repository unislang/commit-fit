/** @file Compare one guidance experiment at a time, charging failures to accepted work. */

import {
  verifyPairs,
  type TaskResult,
  type TrialRecord,
} from '@commit-fit/domain'
import { assess, type Metric, type Outcome } from './outcome-metrics.js'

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
    pass: attempts.length ? (100 * accepted) / attempts.length : null,
    tokens: cost('tokens'),
    model: cost('modelCalls'),
    tools: cost('toolCalls'),
    time: cost('elapsedMs'),
    waste: calls ? (100 * failed) / calls : null,
    coverage: attempts.length
      ? (100 * attempts.filter((t) => t.tokens !== null).length) /
        attempts.length
      : null,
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

/**
 * Compare attempts within one task, holding the task and its oracle fixed.
 * @param task - Imported task with both variants.
 * @param minimum - Minimum attempts per variant for a directional comparison.
 * @returns Aggregate cost and acceptance observations plus paired complexity evidence.
 */
export function replayOutcomes(task: TaskResult, minimum: number) {
  const baseline = usage(task.trials.filter((t) => t.variant === 'baseline'))
  const candidate = usage(task.trials.filter((t) => t.variant === 'candidate'))
  const samples = Math.min(baseline.attempts, candidate.attempts)
  const guard =
    samples >= minimum &&
    candidate.pass !== null &&
    baseline.pass !== null &&
    candidate.pass < baseline.pass
  const noPasses = baseline.pass === 0 && candidate.pass === 0
  const reportedOnly =
    task.oracle === 'docker' &&
    task.trials.some((t) => t.acceptance === 1 && t.passed === undefined)
  const rows: Outcome[] = []
  for (const key of [
    'pass',
    'tokens',
    'model',
    'tools',
    'time',
    'waste',
    'coverage',
  ] as const) {
    const reference = baseline[key]
    rows.push(
      assess(
        measures[key],
        {
          current: candidate[key],
          reference,
          low: reference,
          high: reference,
          samples,
          minimum,
        },
        guard,
      ),
    )
  }
  const pass = rows[0]
  if (noPasses && pass && samples >= minimum)
    rows[0] = { ...pass, status: 'Below norm' }
  const { summary, discrepancies } = verifyPairs(task)
  const complexity = summary.find((s) => s.metric === 'complexity')
  rows.push(
    assess(
      {
        name: 'Paired complexity saved',
        paired: true,
        unit: 'CC',
        higherIsBetter: true,
        action:
          'Median reduction on accepted pairs with comparable measured paths. Inspect moved branches.',
      },
      {
        current: complexity?.medianSaved ?? null,
        reference: 0,
        low: 0,
        high: 0,
        samples: complexity?.pairs ?? 0,
        minimum,
      },
      guard,
    ),
  )
  return {
    baseline,
    candidate,
    rows,
    guard,
    noPasses,
    reportedOnly,
    summary,
    discrepancies,
  }
}
/** Paired cost and acceptance assessment of one replay task. */
export type ReplayOutcomes = ReturnType<typeof replayOutcomes>
