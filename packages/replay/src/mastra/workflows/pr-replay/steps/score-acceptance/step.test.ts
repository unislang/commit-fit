/** @file Test score-acceptance execution in isolation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { createWorkflow } from '@mastra/core/workflows'
import { createScoreAcceptanceStep } from './step.js'

describe('step.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('createScoreAcceptanceStep', () => {
    it('should run independently with only the declared data', async () => {
      const step = createScoreAcceptanceStep('test')
      const workflow = createWorkflow({
        id: 'test',
        inputSchema: step.inputSchema,
        outputSchema: step.outputSchema,
      })
        .then(step)
        .commit()
      const run = await workflow.createRun()
      const result = await run.start({
        inputData: { changed: false, completed: true, passed: true },
      })
      expect(result).toMatchObject({
        status: 'success',
        result: { acceptance: 0 },
      })
    })
  })
})
