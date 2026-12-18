/** @file Define Mastra scorers for task acceptance and the fraction of exact reference matches. */

import { createScorer } from '@mastra/core/evals'
import { z } from 'zod'

export const acceptanceScorer = createScorer({
  id: 'task-accepted',
  description:
    'Completed with changes and passed the selected acceptance oracle',
  type: {
    input: z.string(),
    output: z.object({
      completed: z.boolean(),
      changed: z.boolean(),
      passed: z.boolean(),
    }),
  },
}).generateScore(({ run }) =>
  Number(run.output.completed && run.output.changed && run.output.passed),
)
export const referenceScorer = createScorer({
  id: 'exact-files',
  description: 'Fraction of editable paths identical to historical head',
  type: { input: z.string(), output: z.array(z.boolean()).min(1) },
}).generateScore(
  ({ run }) => run.output.filter(Boolean).length / run.output.length,
)
