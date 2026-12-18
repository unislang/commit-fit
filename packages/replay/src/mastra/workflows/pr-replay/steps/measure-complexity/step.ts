/** @file Define the Mastra step to measure the candidate’s cyclomatic complexity. */

import { createStep } from '@mastra/core/workflows'
import type { Edits } from '../../changes.js'
import type { z } from 'zod'
import { measureComplexityInputsSchema } from './inputs.schema.js'
import { measureComplexityOutputsSchema } from './outputs.schema.js'

/**
 * Bind the dependencies required to measure the candidate’s cyclomatic complexity.
 * @param measure - Callback measuring the edited snapshot.
 * @returns A typed complexity measurement step.
 */
export function createMeasureComplexityStep(
  measure: (edits: Edits) => z.infer<typeof measureComplexityOutputsSchema>,
) {
  return createStep({
    id: 'measure-complexity',
    inputSchema: measureComplexityInputsSchema,
    outputSchema: measureComplexityOutputsSchema,
    /**
     * Validate the metrics returned by the trial evaluator.
     * @param options - Validated workflow input.
     * @returns Complexity totals, delta and measured paths.
     * @throws If evaluation or metric validation fails.
     */
    execute: ({ inputData }) => {
      return Promise.resolve(
        measureComplexityOutputsSchema.parse(measure(inputData.edits)),
      )
    },
  })
}
