/** @file Draft a single-step workflow and probe input contracts so each step suite checks only its declared contract. */

import { createWorkflow, type Step } from '@mastra/core/workflows'
import type { z } from 'zod'

/**
 * Offer a step the historical answer beside an otherwise valid input.
 * @param schema - Input contract of the step.
 * @param input - Input that the contract accepts.
 * @returns Whether the contract admits the undeclared `reference` field.
 */
export function admitsReference(schema: z.ZodType, input: object) {
  return schema.safeParse({ ...input, reference: 'private' }).success
}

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
