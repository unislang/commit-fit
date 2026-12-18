/** @file Define the Mastra step to score completion, changed files and verification together. */

import { createStep } from '@mastra/core/workflows'
import { acceptanceScorer } from '../../../../scorers/replay.js'
import { scoreAcceptanceInputsSchema } from './inputs.schema.js'
import { scoreAcceptanceOutputsSchema } from './outputs.schema.js'

/**
 * Bind the dependencies required to score completion, changed files and verification together.
 * @param taskId - Task identifier for the scorer.
 * @returns A typed acceptance scoring step.
 */
export function createScoreAcceptanceStep(taskId: string) {
  return createStep({
    id: 'score-acceptance',
    inputSchema: scoreAcceptanceInputsSchema,
    outputSchema: scoreAcceptanceOutputsSchema,
    /**
     * Combine implementation and verification evidence using Mastra Evals.
     * @param options - Validated workflow input.
     * @returns Binary acceptance score.
     * @throws If scoring or output validation fails.
     */
    execute: async ({ inputData }) => {
      const { score } = await acceptanceScorer.run({
        input: taskId,
        output: inputData,
      })
      return scoreAcceptanceOutputsSchema.parse({ acceptance: score })
    },
  })
}
