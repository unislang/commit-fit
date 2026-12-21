/** @file Test native step conversion and registration. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { z } from 'zod'
import { createStep } from '@mastra/core/workflows'
import { Mastra } from '@mastra/core/mastra'
import { word } from './word.js'

describe('word.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('word', () => {
    it('should wrap native steps and preserves constrained nullable number fields', async () => {
      const schema = z.strictObject({
        count: z.int().nonnegative().nullable(),
        name: z.string(),
      })
      const block = word(
        createStep({
          id: 'copy',
          inputSchema: schema,
          outputSchema: schema,
          /**
           * Pass the adapter test payload through the native step.
           * @param options - Step inputs.
           * @returns Unchanged input data.
           */
          execute: ({ inputData }) => Promise.resolve(inputData),
        }),
      )
      expect(block.outputSchema.properties.count).toMatchObject({
        type: ['integer', 'null'],
        minimum: 0,
      })
      const mastra = new Mastra({ logger: false })
      try {
        block.register(mastra)
        const run = await mastra.getWorkflow('copy').createRun()
        await expect(
          run.start({ inputData: { count: -1, name: 'x' } }),
        ).rejects.toThrow()
      } finally {
        await mastra.shutdown()
      }
    })
  })
})
