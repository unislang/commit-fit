/** @file Test replay runtime lifecycle. */

import { createStep, createWorkflow } from '@mastra/core/workflows'
import { expect, test, vi } from 'vitest'
import { defaults } from '@commit-fit/domain'
import * as workflows from './workflows/pr-replay/workflow.js'
import { implementTaskInputsSchema } from './workflows/pr-replay/steps/implement-task/index.js'
import { resultSchema } from './workflows/pr-replay/trial.schema.js'
import { createReplayRuntime } from './index.js'

const context: workflows.ReplayContext = {
  task: { id: 'task', files: ['app'], context: [], prompt: 'fix' },
  initial: new Map(),
  reference: new Map(),
  guidance: { baseline: 'A', candidate: 'B' },
  settings: defaults,
  options: { provider: 'local' },
  maxSteps: 2,
}

test('preserves failed workflow causes for diagnostics', async () => {
  const runtime = await createReplayRuntime(context)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    await expect(runtime.run('baseline')).rejects.toMatchObject({
      message: 'Replay workflow did not complete for task (baseline, failed)',
      cause: { message: 'Replay requires a model' },
    })
  } finally {
    await runtime.shutdown()
  }
})

test('a suspended run cannot contribute a score', async () => {
  const contracts = {
    inputSchema: implementTaskInputsSchema,
    outputSchema: resultSchema,
  }
  const suspended = createWorkflow({ id: 'pr-replay', ...contracts })
    .then(
      createStep({
        id: 'pause',
        ...contracts,
        /**
         * Exercise the incomplete workflow path.
         * @param options - Workflow controls including suspension.
         * @returns Suspended step result.
         */
        execute: ({ suspend }) => Promise.resolve(suspend({})),
      }),
    )
    .commit()
  vi.spyOn(workflows, 'registerReplayWorkflow').mockImplementationOnce(
    (mastra) => {
      mastra.addWorkflow(suspended)
      return Promise.resolve()
    },
  )
  const runtime = await createReplayRuntime(context)
  try {
    await expect(runtime.run('candidate')).rejects.toThrow(
      'candidate, suspended',
    )
  } finally {
    await runtime.shutdown()
  }
})

test('propagates registration failures before any trial starts', async () => {
  vi.spyOn(workflows, 'registerReplayWorkflow').mockRejectedValueOnce(
    Error('bad definition'),
  )
  await expect(createReplayRuntime(context)).rejects.toThrow('bad definition')
})
