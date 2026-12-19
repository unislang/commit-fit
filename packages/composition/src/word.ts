/** @file Adapt one typed Mastra step to a reusable workflow block. */

import {
  createWorkflow,
  type DefaultEngineType,
  type Step,
} from '@mastra/core/workflows'
import type { Mastra } from '@mastra/core/mastra'
import { z } from 'zod'

const contract = z
  .object({
    type: z.literal('object'),
    properties: z.record(z.string(), z.record(z.string(), z.unknown())),
    required: z.array(z.string()).default([]),
  })
  .loose()
export type Contract = z.infer<typeof contract>

/** One reusable workflow operation with validated input and output contracts. */
export interface Word {
  id: string
  inputSchema: Contract
  outputSchema: Contract
  register: (mastra: Mastra) => void
}

// Zod emits anyOf for constrained nullable numbers. Mastra's dynamic
// schema reader supports the equivalent type array instead.
/**
 * Normalize nullable numeric contracts for the dynamic workflow reader.
 * @param schema - JSON Schema emitted by Zod.
 * @returns A compatible object contract.
 * @throws If the root schema is unsupported.
 */
function fields(schema: unknown): Contract {
  const result = contract.parse(schema)
  for (const [key, field] of Object.entries(result.properties)) {
    const nullable = z
      .tuple([
        z.looseObject({ type: z.enum(['integer', 'number']) }),
        z.strictObject({ type: z.literal('null') }),
      ])
      .safeParse(field.anyOf)
    if (nullable.success) {
      const [numeric] = nullable.data
      result.properties[key] = { ...numeric, type: [numeric.type, 'null'] }
    }
  }
  return result
}

type NativeStep<I = unknown, O = unknown> = Step<
  string,
  unknown,
  I,
  O,
  unknown,
  unknown,
  DefaultEngineType
>
/**
 * Adapt a typed step without requiring callers to widen its input or output types.
 * @param step - Native Mastra step whose schemas define the block boundary.
 * @returns A reusable word with its registration callback.
 * @throws If the schemas cannot be exported as object contracts.
 */
export function word<Input, Output>(step: NativeStep<Input, Output>): Word
/**
 * Expose both schema contracts and a deferred registration function.
 * @param step - Native step with standard input and output schemas.
 * @returns A reusable single-step block.
 * @throws If either schema cannot be converted.
 */
export function word(step: NativeStep): Word {
  const { id, inputSchema, outputSchema } = step
  return {
    id,
    inputSchema: fields(
      inputSchema['~standard'].jsonSchema.input({ target: 'draft-7' }),
    ),
    outputSchema: fields(
      outputSchema['~standard'].jsonSchema.output({ target: 'draft-7' }),
    ),
    /**
     * Commit the single-step workflow into the supplied runtime.
     * @param mastra - Mastra instance receiving the block.
     * @throws If workflow creation or registration fails.
     */
    register(mastra) {
      const workflow = createWorkflow({
        id,
        inputSchema,
        outputSchema,
        options: { validateInputs: true },
      })
        .then(step)
        .commit()
      mastra.addWorkflow(workflow)
    },
  }
}
