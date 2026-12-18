/** @file Define the Mastra step to verify a proposed implementation. */

import { createStep } from '@mastra/core/workflows'
import type { Edits } from '../../changes.js'
import { verifyImplementationInputsSchema } from './inputs.schema.js'
import { verifyImplementationOutputsSchema } from './outputs.schema.js'

/**
 * Bind the dependencies required to verify a proposed implementation.
 * @param check - Optional approved acceptance check.
 * @returns A typed implementation verification step.
 */
export function createVerifyImplementationStep(
  check: ((edits: Edits) => boolean) | undefined,
) {
  return createStep({
    id: 'verify-implementation',
    inputSchema: verifyImplementationInputsSchema,
    outputSchema: verifyImplementationOutputsSchema,
    /**
     * Run the supplied check or require an exact reference match.
     * @param options - Validated workflow input.
     * @returns Pass or fail outcome for the implementation.
     * @throws If the check cannot run or its output is invalid.
     */
    execute: ({ inputData }) => {
      const passed = check
        ? check(inputData.edits)
        : inputData.referenceMatch === 1
      return Promise.resolve(
        verifyImplementationOutputsSchema.parse({ passed }),
      )
    },
  })
}
