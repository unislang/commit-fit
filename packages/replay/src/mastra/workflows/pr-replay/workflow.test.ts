/** @file Test workflow registration and replay execution. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { Mastra } from '@mastra/core/mastra'
import { replayContext } from '../../context.fixtures.js'
import { registerReplayWorkflow } from './workflow.js'

describe('workflow.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('registerReplayWorkflow', () => {
    it('should register a nested replay page and reject unknown guidance variants', async () => {
      const mastra = new Mastra({ logger: false })
      try {
        await registerReplayWorkflow(mastra, replayContext())
        const workflow = mastra.getWorkflow('pr-replay')
        expect(workflow.origin).toBe('dynamic')
        expect(mastra.getWorkflow('check-solution').origin).toBe('dynamic')
        const run = await workflow.createRun()
        await expect(
          run.start({ inputData: { variant: 'override' } }),
        ).rejects.toThrow()
      } finally {
        await mastra.shutdown()
      }
    })
  })
})
