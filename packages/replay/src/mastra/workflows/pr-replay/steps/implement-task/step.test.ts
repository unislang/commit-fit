/** @file Test implement-task execution in isolation. */

import { createWorkflow } from '@mastra/core/workflows'
import { expect, test, vi } from 'vitest'
import { createImplementTaskStep } from './step.js'

vi.mock('../../../../agents/implementer.js', () => ({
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

test('each implementation starts with the base and emits only changed paths', async () => {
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
  for (const variant of ['baseline', 'candidate'] as const) {
    const run = await workflow.createRun()
    const result = await run.start({ inputData: { variant } })
    expect(result).toMatchObject({
      status: 'success',
      result: {
        variant,
        edits: [
          {
            path: 'src.ts',
            content: variant === 'baseline' ? 'before' : 'after',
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
