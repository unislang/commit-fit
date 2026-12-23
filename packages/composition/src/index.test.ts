/** @file Test execution of composed Mastra workflows. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { createStep } from '@mastra/core/workflows'
import { Mastra } from '@mastra/core/mastra'
import { z } from 'zod'
import { word, compile, definitionsSchema } from './index.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('compile', () => {
    it('should run a JSON story composed of pages, paragraphs, words and explicit bindings', async () => {
      const count = z.strictObject({ count: z.number() })
      const add = word(
        createStep({
          id: 'add',
          inputSchema: count,
          outputSchema: count,
          /**
           * Increment the input count.
           * @param options - Workflow step input.
           * @returns Incremented count.
           */
          execute: ({ inputData }) =>
            Promise.resolve({ count: inputData.count + 1 }),
        }),
      )
      const scale = word(
        createStep({
          id: 'scale',
          inputSchema: z.strictObject({ amount: z.number() }),
          outputSchema: count,
          /**
           * Double the mapped amount.
           * @param options - Workflow step input.
           * @returns Doubled count.
           */
          execute: ({ inputData }) =>
            Promise.resolve({ count: inputData.amount * 2 }),
        }),
      )
      const definitions = definitionsSchema.parse([
        { id: 'increment', kind: 'paragraph', sequence: ['add'] },
        {
          id: 'double-next',
          kind: 'page',
          sequence: [
            'increment',
            { use: 'scale', bind: { amount: 'increment.count' } },
          ],
        },
        {
          id: 'calculate',
          kind: 'story',
          sequence: ['double-next', { use: 'double-next', as: 'again' }],
        },
      ])
      const mastra = new Mastra({ logger: false })
      try {
        const graphs = compile([add, scale], definitions)
        expect(JSON.parse(JSON.stringify(graphs))).toEqual(graphs)
        add.register(mastra)
        scale.register(mastra)
        await mastra.addDynamicWorkflows(graphs)
        const run = await mastra.getWorkflow('calculate').createRun()
        const result = await run.start({ inputData: { count: 3 } })
        expect(result).toMatchObject({
          status: 'success',
          result: { count: 18 },
        })
      } finally {
        await mastra.shutdown()
      }
    })
    it('should reject incompatible wiring before execution', async () => {
      const number = z.strictObject({ value: z.number() })
      const text = z.strictObject({ value: z.string() })
      const one = word(
        createStep({
          id: 'number',
          inputSchema: number,
          outputSchema: number,
          /**
           * Forward the first contract fixture.
           * @param options - Workflow step input.
           * @returns Original payload.
           */
          execute: ({ inputData }) => Promise.resolve(inputData),
        }),
      )
      const two = word(
        createStep({
          id: 'text',
          inputSchema: text,
          outputSchema: text,
          /**
           * Preserve the second contract fixture.
           * @param options - Workflow step input.
           * @returns Original payload.
           */
          execute: ({ inputData }) => Promise.resolve(inputData),
        }),
      )
      const mastra = new Mastra({ logger: false })
      try {
        one.register(mastra)
        two.register(mastra)
        const graphs = compile(
          [one, two],
          [{ kind: 'paragraph', id: 'bad', sequence: ['number', 'text'] }],
        )
        await expect(mastra.addDynamicWorkflows(graphs)).rejects.toThrow()
      } finally {
        await mastra.shutdown()
      }
    })
  })
})
