/** @file Test verify-implementation execution in isolation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { createWorkflow } from '@mastra/core/workflows'
import { createVerifyImplementationStep } from './step.js'

describe('step.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('createVerifyImplementationStep', () => {
    it('should run independently with only the declared data', async () => {
      const step = createVerifyImplementationStep(undefined)
      const workflow = createWorkflow({
        id: 'test',
        inputSchema: step.inputSchema,
        outputSchema: step.outputSchema,
      })
        .then(step)
        .commit()
      const run = await workflow.createRun()
      const result = await run.start({
        inputData: { edits: [], referenceMatch: 0.9 },
      })
      expect(result).toMatchObject({
        status: 'success',
        result: { passed: false },
      })
    })
  })
})
