/** @file Run paired guidance experiments and publish comparable trial measurements. */

import type { ModelFactory } from '@commit-fit/ai'
import {
  inferenceDefaults,
  type Settings,
  type ReviewOptions,
} from '@commit-fit/domain'
import { acceptance } from './acceptance.js'
import {
  prepare,
  digest,
  type Files,
  type PreparedTask,
  type TaskCheck,
} from './manifest.js'
import { compare, summarize, evaluateComplexity } from './evaluate.js'
import { createReplayRuntime } from './mastra/index.js'
import type { Trial } from './mastra/workflows/pr-replay/trial.schema.js'

type Profile = ReviewOptions & { factory?: ModelFactory }
type Plan = ReturnType<typeof prepare>
type Runtime = Awaited<ReturnType<typeof createReplayRuntime>>

/**
 * Build the complete control snapshot from the historical head.
 * @param entry - Pinned inputs and historical files for one task.
 * @returns Base snapshot with each editable path as the reference has it.
 */
function controlSnapshot(entry: PreparedTask) {
  const control = new Map(entry.initial)
  for (const path of entry.task.files) {
    const value = entry.reference.get(path)
    if (value === undefined) control.delete(path)
    else control.set(path, value)
  }
  return control
}

/**
 * Run a check on the base and, only when that fails, on the control solution.
 * @param check - Operator-approved acceptance check.
 * @param initial - Base snapshot.
 * @param control - Expected complete solution.
 * @returns Whether the check fails on the base and passes on the control.
 */
function discriminates(check: TaskCheck, initial: Files, control: Files) {
  return !acceptance(initial, check) && acceptance(control, check)
}

/**
 * Require an authorized check that tells the base from the historical head.
 * @param check - Operator-approved acceptance check.
 * @param entry - Pinned inputs for one task.
 * @param control - Expected complete solution.
 * @param allowDocker - Explicit authorization for the manifest check.
 * @throws If unauthorized or if the check cannot distinguish the base and reference.
 */
function verifyCheck(
  check: TaskCheck,
  entry: PreparedTask,
  control: Files,
  allowDocker: boolean,
) {
  if (!allowDocker)
    throw Error('Review the check and pass --allow-docker to run it')
  if (!discriminates(check, entry.initial, control))
    throw Error(
      'Acceptance check must fail on base and pass on historical head',
    )
}

/**
 * Validate the historical reference before starting any agent in the experiment.
 * @param entry - Pinned inputs and historical files for one task.
 * @param allowDocker - Explicit authorization for the manifest check.
 * @returns Task with its expected complete control snapshot.
 */
function preflight(entry: PreparedTask, allowDocker: boolean) {
  const control = controlSnapshot(entry)
  const { check } = entry.task
  if (check) verifyCheck(check, entry, control, allowDocker)
  return { ...entry, control }
}

/**
 * Run one baseline and one candidate attempt, alternating which goes first.
 * @param runtime - Mastra runner bound to a single task.
 * @param round - Zero-based round number.
 * @returns Both attempts in execution order and their paired savings.
 */
async function runRound(runtime: Runtime, round: number) {
  const order =
    round % 2
      ? (['candidate', 'baseline'] as const)
      : (['baseline', 'candidate'] as const)
  const first = await runtime.run(order[0])
  const second = await runtime.run(order[1])
  const comparison =
    first.variant === 'baseline'
      ? compare(first, second)
      : compare(second, first)
  return {
    attempts: [first, second],
    pair: { round: round + 1, ...comparison },
  }
}

/**
 * Balance variant order across rounds and always shut down the isolated runtime.
 * @param runtime - Mastra runner bound to a single task.
 * @param repetitions - Number of two-attempt rounds.
 * @returns Ordered attempts and paired savings.
 */
async function runRounds(runtime: Runtime, repetitions: number) {
  const trials: Trial[] = []
  const pairs = []
  try {
    for (let round = 0; round < repetitions; round++) {
      const { attempts, pair } = await runRound(runtime, round)
      trials.push(...attempts)
      pairs.push(pair)
    }
  } finally {
    await runtime.shutdown()
  }
  return { trials, pairs }
}

/**
 * Run every round of one task and describe its inputs and outcomes.
 * @param entry - Task with its snapshots and control solution.
 * @param plan - Guidance, step budget and repetitions.
 * @param settings - Workspace analysis settings.
 * @param profile - Resolved review profile and optional model factory.
 * @returns Task provenance, reference complexity, trials and paired summary.
 */
async function runTask(
  entry: ReturnType<typeof preflight>,
  plan: Plan,
  settings: Settings,
  profile: Profile,
) {
  const { task, initial, reference, commits, control } = entry
  const { factory, ...options } = profile
  const runtime = await createReplayRuntime({
    task,
    initial,
    reference,
    settings,
    options,
    factory,
    guidance: { baseline: plan.baseline, candidate: plan.candidate },
    maxSteps: plan.maxSteps,
  })
  const { trials, pairs } = await runRounds(runtime, plan.repetitions)
  return {
    id: task.id,
    commits,
    promptHash: digest(task.prompt),
    files: task.files,
    context: task.context,
    summary: summarize(pairs),
    checkHash: digest(JSON.stringify(task.check ?? null)),
    referenceComplexity: evaluateComplexity(task, initial, control, settings),
    oracle: task.check ? 'docker' : 'exact-reference',
    trials,
    pairs,
  }
}

/**
 * Report the inference policy applied to every trial.
 * @param profile - Resolved review profile.
 * @returns Provider, model and effective temperature and deadline.
 */
function inference(profile: Profile) {
  return {
    provider: profile.provider,
    model: profile.model,
    temperature: profile.temperature ?? inferenceDefaults.temperature,
    timeoutMs: profile.timeoutMs ?? inferenceDefaults.timeoutMs,
  }
}

/**
 * Prepare tasks, alternate trial variants and summarize paired savings.
 * @param repo - Local Git repository.
 * @param manifest - Replay manifest path.
 * @param settings - Workspace analysis settings.
 * @param profile - Resolved review profile and optional model factory.
 * @param allowDocker - Explicit permission for Docker checks.
 * @returns Experiment metadata, individual trials and paired summaries.
 */
export async function replay(
  repo: string,
  manifest: string,
  settings: Settings,
  profile: Profile,
  allowDocker: boolean,
) {
  const plan = prepare(repo, manifest, settings)
  const results = []
  const tasks = plan.tasks.map((entry) => preflight(entry, allowDocker))
  for (const entry of tasks)
    results.push(await runTask(entry, plan, settings, profile))
  return {
    generated: new Date().toISOString(),
    pr: plan.pr,
    base: plan.base,
    head: plan.head,
    changed: plan.changed,
    ...inference(profile),
    baselineHash: digest(plan.baseline),
    candidateHash: digest(plan.candidate),
    maxSteps: plan.maxSteps,
    results,
  }
}
