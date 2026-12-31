/** @file Draft a single-step workflow so each step suite checks only its declared contract. */

import { createWorkflow, type Step } from '@mastra/core/workflows'

/**
 * Open a workflow that accepts and returns exactly what one step declares.
 * @param step - Step under test, which the caller chains as the only member.
 * @returns Uncommitted workflow bound to the contracts of the step.
 */
export function isolate<Input, Output>(
  step: Pick<
    Step<string, unknown, Input, Output>,
    'inputSchema' | 'outputSchema'
  >,
) {
  return createWorkflow({
    id: 'test',
    inputSchema: step.inputSchema,
    outputSchema: step.outputSchema,
  })
}
