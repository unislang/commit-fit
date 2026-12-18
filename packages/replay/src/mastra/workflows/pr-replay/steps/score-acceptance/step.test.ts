/** @file Test score-acceptance execution in isolation. */

import { createWorkflow } from '@mastra/core/workflows'
import { expect, test } from 'vitest'
import { createScoreAcceptanceStep } from './step.js'

test('score-acceptance runs independently with only the declared data', async () => {
  const step = createScoreAcceptanceStep('test')
  const workflow = createWorkflow({
    id: 'test',
    inputSchema: step.inputSchema,
    outputSchema: step.outputSchema,
  })
    .then(step)
    .commit()
  const run = await workflow.createRun()
  const result = await run.start({
    inputData: { changed: false, completed: true, passed: true },
  })
  expect(result).toMatchObject({ status: 'success', result: { acceptance: 0 } })
})
