/** @file Run paired guidance experiments and publish comparable trial measurements. */

import type { ModelFactory } from '@commit-fit/ai'
import {
  inferenceDefaults,
  type Settings,
  type ReviewOptions,
} from '@commit-fit/domain'
import { acceptance } from './acceptance.js'
import { prepare, digest } from './manifest.js'
import { compare, summarize, evaluateComplexity } from './evaluate.js'
import { createReplayRuntime } from './mastra/index.js'
import type { Trial } from './mastra/workflows/pr-replay/trial.schema.js'

/**
 * Validate the historical reference before starting any agent in the experiment.
 * @param entry - Pinned inputs and historical files for one task.
 * @param allowDocker - Explicit authorization for the manifest check.
 * @returns Task with its expected complete control snapshot.
 * @throws If unauthorized or if the check cannot distinguish the base and reference.
 */
function preflight(
  entry: ReturnType<typeof prepare>['tasks'][number],
  allowDocker: boolean,
) {
  const { task, initial, reference } = entry
  const control = new Map(initial)
  for (const path of task.files) {
    const value = reference.get(path)
    if (value === undefined) control.delete(path)
    else control.set(path, value)
  }
  if (task.check) {
    if (!allowDocker)
      throw Error('Review the check and pass --allow-docker to run it')
    if (acceptance(initial, task.check) || !acceptance(control, task.check))
      throw Error(
        'Acceptance check must fail on base and pass on historical head',
      )
  }
  return { ...entry, control }
}

/**
 * Balance variant order across rounds and always shut down the isolated runtime.
 * @param runtime - Mastra runner bound to a single task.
 * @param repetitions - Number of two-attempt rounds.
 * @returns Ordered attempts and paired savings.
 * @throws If a trial or runtime shutdown fails.
 */
async function runRounds(
  runtime: Awaited<ReturnType<typeof createReplayRuntime>>,
  repetitions: number,
) {
  const trials: Trial[] = []
  const pairs = []
  try {
    for (let round = 0; round < repetitions; round++) {
      const first = await runtime.run(round % 2 ? 'candidate' : 'baseline')
      const second = await runtime.run(round % 2 ? 'baseline' : 'candidate')
      trials.push(first, second)
      const comparison =
        first.variant === 'baseline'
          ? compare(first, second)
          : compare(second, first)
      pairs.push({ round: round + 1, ...comparison })
    }
  } finally {
    await runtime.shutdown()
  }
  return { trials, pairs }
}

/**
 * Prepare tasks, alternate trial variants and summarize paired savings.
 * @param repo - Local Git repository.
 * @param manifest - Replay manifest path.
 * @param settings - Workspace analysis settings.
 * @param profile - Resolved review profile and optional model factory.
 * @param allowDocker - Explicit permission for Docker checks.
 * @returns Experiment metadata, individual trials and paired summaries.
 * @throws If task preparation, check authorization or trial execution fails.
 */
export async function replay(
  repo: string,
  manifest: string,
  settings: Settings,
  profile: ReviewOptions & { factory?: ModelFactory },
  allowDocker: boolean,
) {
  const { factory, ...options } = profile
  const plan = prepare(repo, manifest, settings)
  const results = []
  const tasks = plan.tasks.map((entry) => preflight(entry, allowDocker))
  for (const { task, initial, reference, commits, control } of tasks) {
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
    results.push({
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
    })
  }
  return {
    generated: new Date().toISOString(),
    pr: plan.pr,
    base: plan.base,
    head: plan.head,
    changed: plan.changed,
    provider: options.provider,
    model: options.model,
    temperature: options.temperature ?? inferenceDefaults.temperature,
    timeoutMs: options.timeoutMs ?? inferenceDefaults.timeoutMs,
    baselineHash: digest(plan.baseline),
    candidateHash: digest(plan.candidate),
    maxSteps: plan.maxSteps,
    results,
  }
}
