/** @file Compose single-purpose implementation, verification and measurement workflows. */

import type { Mastra } from '@mastra/core/mastra'
import type { Settings } from '@commit-fit/domain'
import { compile, word, type Definition } from '@commit-fit/composition'
import { acceptance } from '../../../acceptance.js'
import { evaluateComplexity } from '../../../evaluate.js'
import { applyEdits, type Edits } from './changes.js'
import { resultSchema } from './trial.schema.js'
import {
  createImplementTaskStep,
  type ImplementationContext,
} from './steps/implement-task/index.js'
import { createCompareReferenceStep } from './steps/compare-reference/index.js'
import { createVerifyImplementationStep } from './steps/verify-implementation/index.js'
import { createScoreAcceptanceStep } from './steps/score-acceptance/index.js'
import { createMeasureComplexityStep } from './steps/measure-complexity/index.js'

/** Verification context adding the hidden reference snapshot and evaluation settings. */
export interface ReplayContext extends ImplementationContext {
  reference: ReadonlyMap<string, string>
  settings: Settings
}

export const replayPlan: Definition[] = [
  {
    id: 'check-solution',
    kind: 'paragraph',
    sequence: ['compare-reference', 'verify-implementation'],
    returns: ['referenceMatch', 'passed'],
  },
  {
    id: 'pr-replay',
    kind: 'page',
    sequence: [
      'implement-task',
      'check-solution',
      'score-acceptance',
      'measure-complexity',
    ],
    returns: Object.keys(resultSchema.shape),
  },
]

/**
 * Bind task services to step factories and install the compiled replay plan.
 * @param mastra - Runtime receiving the workflows.
 * @param context - Task snapshots, model options and settings.
 * @returns A promise resolving after registration.
 * @throws When the graph or a step contract is invalid.
 */
export async function registerReplayWorkflow(
  mastra: Mastra,
  context: ReplayContext,
) {
  const { task, initial, reference, settings } = context
  const { check } = task
  /**
   * Reconstruct a trial for an independent evaluator.
   * @param edits - Proposed edits from the implementation step.
   * @returns A new candidate file map.
   * @throws For edits outside the allowed paths.
   */
  const snapshot = (edits: Edits) => applyEdits(initial, task.files, edits)
  const words = [
    word(createImplementTaskStep(context)),
    word(
      createCompareReferenceStep(task.id, (edits) => {
        const files = snapshot(edits)
        return task.files.map((path) => files.get(path) === reference.get(path))
      }),
    ),
    word(
      createVerifyImplementationStep(
        check ? (edits) => acceptance(snapshot(edits), check) : undefined,
      ),
    ),
    word(createScoreAcceptanceStep(task.id)),
    word(
      createMeasureComplexityStep((edits) =>
        evaluateComplexity(task, initial, snapshot(edits), settings),
      ),
    ),
  ]
  const graphs = compile(words, replayPlan)
  for (const block of words) block.register(mastra)
  await mastra.addDynamicWorkflows(graphs)
}
