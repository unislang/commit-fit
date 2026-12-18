/** @file Test compare-reference execution in isolation. */

import { createWorkflow } from '@mastra/core/workflows'
import { expect, test } from 'vitest'
import { createCompareReferenceStep } from './step.js'

test('compare-reference runs independently with only the declared data', async () => {
  const step = createCompareReferenceStep('test', () => [true, false])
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
    result: { referenceMatch: 0.5 },
  })
})
