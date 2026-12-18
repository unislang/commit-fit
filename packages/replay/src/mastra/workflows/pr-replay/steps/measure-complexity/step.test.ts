/** @file Test measure-complexity execution in isolation. */

import { createWorkflow } from '@mastra/core/workflows'
import { expect, test } from 'vitest'
import { createMeasureComplexityStep } from './step.js'

test('measure-complexity runs independently with only the declared data', async () => {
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
