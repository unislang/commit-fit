/** @file Test replay runtime lifecycle. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { createStep, createWorkflow } from '@mastra/core/workflows'
import * as workflows from './workflows/pr-replay/workflow.js'
import { implementTaskInputsSchema } from './workflows/pr-replay/steps/implement-task/index.js'
import { resultSchema } from './workflows/pr-replay/trial.schema.js'
import { replayContext } from './context.fixtures.js'
import { createReplayRuntime } from './index.js'

describe('index.ts', () => {
  const context = replayContext()

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('createReplayRuntime', () => {
    it('should preserve failed workflow causes for diagnostics', async () => {
      const runtime = await createReplayRuntime(context)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        await expect(runtime.run('baseline')).rejects.toMatchObject({
          message:
            'Replay workflow did not complete for task (baseline, failed)',
          cause: { message: 'Replay requires a model' },
        })
      } finally {
        await runtime.shutdown()
      }
    })
    it('should prevent suspended runs from contributing a score', async () => {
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
    it('should propagate registration failures before any trial starts', async () => {
      vi.spyOn(workflows, 'registerReplayWorkflow').mockRejectedValueOnce(
        Error('bad definition'),
      )
      await expect(createReplayRuntime(context)).rejects.toThrow(
        'bad definition',
      )
    })
  })
})
