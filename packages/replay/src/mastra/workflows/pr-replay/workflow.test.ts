/** @file Test workflow registration and replay execution. */

import { expect, test } from 'vitest'
import { Mastra } from '@mastra/core/mastra'
import { defaults } from '@commit-fit/domain'
import { registerReplayWorkflow } from './workflow.js'

test('registers a nested replay page and rejects unknown guidance variants', async () => {
  const mastra = new Mastra({ logger: false })
  try {
    await registerReplayWorkflow(mastra, {
      task: { id: 'task', files: ['app'], context: [], prompt: 'fix' },
      initial: new Map(),
      reference: new Map(),
      guidance: { baseline: 'A', candidate: 'B' },
      settings: defaults,
      options: { provider: 'local' },
      maxSteps: 2,
    })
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
