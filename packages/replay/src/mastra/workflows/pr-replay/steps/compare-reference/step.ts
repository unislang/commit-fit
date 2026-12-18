/** @file Define the Mastra step to compare edited files with historical results. */

import { createStep } from '@mastra/core/workflows'

import { referenceScorer } from '../../../../scorers/replay.js'
import type { Edits } from '../../changes.js'

import { compareReferenceInputsSchema } from './inputs.schema.js'
import { compareReferenceOutputsSchema } from './outputs.schema.js'

/**
 * Bind the dependencies required to compare edited files with historical results.
 * @param taskId - Task identity for scoring.
 * @param matches - Callback comparing each proposed file with its reference.
 * @returns A typed reference comparison step.
 */
export function createCompareReferenceStep(
  taskId: string,
  matches: (edits: Edits) => boolean[],
) {
  return createStep({
    id: 'compare-reference',
    inputSchema: compareReferenceInputsSchema,
    outputSchema: compareReferenceOutputsSchema,
    /**
     * Score the per-file match flags using Mastra Evals.
     * @param options - Validated workflow input.
     * @returns Fraction of editable files matching the reference.
     * @throws If comparison, scoring or validation fails.
     */
    execute: async ({ inputData }) => {
      const { score } = await referenceScorer.run({
        input: taskId,
        output: matches(inputData.edits),
      })
      return compareReferenceOutputsSchema.parse({ referenceMatch: score })
    },
  })
}
