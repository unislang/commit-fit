/** @file Test implement-task execution in isolation. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { createWorkflow } from '@mastra/core/workflows'

describe('step.ts', async () => {
  vi.doMock('../../../../agents/implementer.js', () => ({
    /**
     * Simulate edits on the trial copy.
     * @param _ - Unused task.
     * @param files - Private trial files.
     * @param guidance - Selected guidance.
     * @returns Fixture implementation metrics.
     */
    implement: (_: unknown, files: Map<string, string>, guidance: string) => {
      files.set('src.ts', guidance)
      files.delete('old')
      return Promise.resolve({
        completed: true,
        tools: { writeFile: 2 },
        failures: [],
        modelCalls: 3,
        toolCalls: 2,
        elapsedMs: 1,
        inputTokens: 10,
        outputTokens: 5,
        tokens: 15,
      })
    },
  }))

  const { createImplementTaskStep } = await import('./step.js')

  afterAll(() => {
    vi.doUnmock('../../../../agents/implementer.js')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('createImplementTaskStep', () => {
    it('should start each implementation with the same base', async () => {
      const initial = new Map([
        ['old', 'remove'],
        ['keep', 'unchanged'],
      ])
      const step = createImplementTaskStep({
        task: {
          id: 't',
          prompt: 'rewrite',
          files: ['src.ts', 'old', 'keep'],
          context: [],
        },
        guidance: { baseline: 'before', candidate: 'after' },
        initial,
        options: { provider: 'fixture' },
        maxSteps: 4,
      })
      const workflow = createWorkflow({
        id: 'implement-test',
        inputSchema: step.inputSchema,
        outputSchema: step.outputSchema,
      })
        .then(step)
        .commit()
      for (const [variant, content] of [
        ['baseline', 'before'],
        ['candidate', 'after'],
      ] as const) {
        const run = await workflow.createRun()
        const result = await run.start({ inputData: { variant } })
        expect(result).toMatchObject({
          status: 'success',
          result: {
            variant,
            edits: [
              {
                path: 'src.ts',
                content,
              },
              { path: 'old', content: null },
            ],
          },
        })
      }
      expect([...initial]).toEqual([
        ['old', 'remove'],
        ['keep', 'unchanged'],
      ])
    })
  })
})
