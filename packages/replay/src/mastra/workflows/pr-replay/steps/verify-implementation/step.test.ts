/** @file Test verify-implementation execution in isolation. */

import { createWorkflow } from '@mastra/core/workflows'
import { expect, test } from 'vitest'
import { createVerifyImplementationStep } from './step.js'

test('verify-implementation runs independently with only the declared data', async () => {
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
  expect(result).toMatchObject({ status: 'success', result: { passed: false } })
})
