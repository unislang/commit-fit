/** @file Test measure-complexity execution in isolation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { createWorkflow } from '@mastra/core/workflows'
import { createMeasureComplexityStep } from './step.js'

describe('step.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('createMeasureComplexityStep', () => {
    it('should run independently with only the declared data', async () => {
      const step = createMeasureComplexityStep(() => ({
        complexity: 2,
        complexityDelta: -1,
        measuredPaths: ['a'],
        measuredFiles: 1,
      }))
      const workflow = createWorkflow({
        id: 'test',
        inputSchema: step.inputSchema,
        outputSchema: step.outputSchema,
      })
        .then(step)
        .commit()
      const run = await workflow.createRun()
      const result = await run.start({ inputData: { edits: [] } })
      expect(result).toMatchObject({
        status: 'success',
        result: {
          complexity: 2,
          complexityDelta: -1,
          measuredFiles: 1,
          measuredPaths: ['a'],
        },
      })
    })
  })
})
