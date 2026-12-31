/** @file Test the single-step workflow draft. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { createStep } from '@mastra/core/workflows'
import { z } from 'zod'
import { isolate } from './isolation.fixtures.js'

describe('isolation.fixtures.ts', () => {
  const count = z.strictObject({ count: z.number() })
  const text = z.strictObject({ text: z.string() })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('isolate', () => {
    it('should bind the workflow to the contracts of the step', async () => {
      const execute = vi.fn(() => Promise.resolve({ text: 'two' }))
      const step = createStep({
        id: 'describe-count',
        inputSchema: count,
        outputSchema: text,
        execute,
      })
      const draft = isolate(step)
      expect(draft.id).toBe('test')
      expect(draft.inputSchema).toBe(step.inputSchema)
      expect(draft.outputSchema).toBe(step.outputSchema)
      const run = await draft.then(step).commit().createRun()
      expect(await run.start({ inputData: { count: 2 } })).toMatchObject({
        status: 'success',
        result: { text: 'two' },
      })
      expect(execute).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ inputData: { count: 2 } }),
      )
    })
  })
})
