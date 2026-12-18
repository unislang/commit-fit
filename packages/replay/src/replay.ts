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
 * Prepare tasks, alternate trial variants and summarize paired savings.
 * @param repo - Local Git repository.
 * @param manifest - Replay manifest path.
 * @param settings - Workspace analysis settings.
 * @param options - Resolved review profile.
 * @param allowDocker - Explicit permission for Docker checks.
 * @param factory - Optional model factory.
 * @returns Experiment metadata, individual trials and paired summaries.
 * @throws If task preparation, check authorization or trial execution fails.
 */
export async function replay(
  repo: string,
  manifest: string,
  settings: Settings,
  options: ReviewOptions,
  allowDocker: boolean,
  factory?: ModelFactory,
) {
  const plan = prepare(repo, manifest, settings)
  const results = []
  for (const { task, initial, reference, commits } of plan.tasks) {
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
    const trials: Trial[] = []
    const pairs = []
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
    try {
      for (let round = 0; round < plan.repetitions; round++) {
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
