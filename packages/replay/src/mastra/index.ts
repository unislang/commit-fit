/** @file Own the runtime lifecycle for one replay task. */

import { Mastra } from '@mastra/core/mastra'
import {
  registerReplayWorkflow,
  type ReplayContext,
} from './workflows/pr-replay/workflow.js'
import {
  implementTaskInputsSchema,
  type Variant,
} from './workflows/pr-replay/steps/implement-task/index.js'
import { resultSchema, type Trial } from './workflows/pr-replay/trial.schema.js'

/**
 * Initialize a Mastra instance and register the composed trial workflow.
 * @param context - Bound task resources and policy.
 * @returns Trial runner and shutdown operation.
 * @throws When workflow registration fails.
 */
export async function createReplayRuntime(context: ReplayContext) {
  const mastra = new Mastra({ logger: false })
  try {
    await registerReplayWorkflow(mastra, context)
  } catch (error) {
    await mastra.shutdown()
    throw error
  }
  const workflow = mastra.getWorkflow('pr-replay')
  return {
    /**
     * Execute the selected variant and validate its measurements.
     * @param variant - Baseline or candidate selector.
     * @returns Trial statistics including evaluation overhead.
     * @throws For incomplete workflows or invalid results.
     */
    async run(variant: Variant): Promise<Trial> {
      const run = await workflow.createRun()
      const start = performance.now()
      const outcome = await run.start({
        inputData: implementTaskInputsSchema.parse({ variant }),
      })
      if (outcome.status !== 'success')
        throw new Error(
          `Replay workflow did not complete for ${context.task.id} (${variant}, ${outcome.status})`,
          { cause: outcome.status === 'failed' ? outcome.error : undefined },
        )
      const trial = resultSchema.parse(outcome.result)
      return {
        ...trial,
        evaluationMs: Math.max(
          0,
          Math.round(performance.now() - start) - trial.elapsedMs,
        ),
      }
    },
    /**
     * Release the task runtime after all rounds.
     * @returns A promise resolving after Mastra shuts down.
     * @throws If resource cleanup fails.
     */
    shutdown: () => mastra.shutdown(),
  }
}
