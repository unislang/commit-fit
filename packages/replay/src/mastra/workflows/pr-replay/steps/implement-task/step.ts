/** @file Define the Mastra step to implement one task under the selected instructions. */

import { createStep } from '@mastra/core/workflows'
import type { ModelFactory } from '@commit-fit/ai'
import type { ReviewOptions } from '@commit-fit/domain'
import { implement } from '../../../../agents/implementer.js'
import type { Task } from '../../../../../manifest.js'
import { implementTaskInputsSchema, type Variant } from './inputs.schema.js'
import { implementTaskOutputsSchema } from './outputs.schema.js'

/** Shared trial inputs. Each variant receives its own writable copy of the initial files. */
export interface ImplementationContext {
  task: Task
  initial: ReadonlyMap<string, string>
  guidance: Record<Variant, string>
  options: ReviewOptions
  maxSteps: number
  factory?: ModelFactory | undefined
}

/**
 * Bind the dependencies required to implement one task under the selected instructions.
 * @param options - Bound task, source snapshot, guidance variants and model policy.
 * @returns A typed agent implementation step.
 */
export function createImplementTaskStep({
  task,
  initial,
  guidance,
  options,
  maxSteps,
  factory,
}: ImplementationContext) {
  return createStep({
    id: 'implement-task',
    inputSchema: implementTaskInputsSchema,
    outputSchema: implementTaskOutputsSchema,
    /**
     * Run one variant on a private snapshot and extract its edits.
     * @param options - Validated workflow input.
     * @returns Edits, completion status and usage measurements.
     * @throws If the agent fails or returns invalid measurements.
     */
    execute: async ({ inputData: { variant } }) => {
      const files = new Map(initial)
      const usage = await implement(task, files, guidance[variant], options, {
        maxSteps,
        factory,
      })
      const edits = task.files
        .filter((path) => initial.get(path) !== files.get(path))
        .map((path) => ({ path, content: files.get(path) ?? null }))
      return implementTaskOutputsSchema.parse({
        ...usage,
        variant,
        edits,
        changed: edits.length > 0,
      })
    },
  })
}
