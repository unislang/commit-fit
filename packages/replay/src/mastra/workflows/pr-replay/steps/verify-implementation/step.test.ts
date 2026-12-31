/** @file Test verify-implementation execution in isolation. */

import { describe, it, expect } from 'vitest'
import { isolate } from '../isolation.fixtures.js'
import { createVerifyImplementationStep } from './step.js'

describe('step.ts', () => {
  describe('createVerifyImplementationStep', () => {
    it('should run independently with only the declared data', async () => {
      const step = createVerifyImplementationStep(undefined)
      const run = await isolate(step).then(step).commit().createRun()
      const result = await run.start({
        inputData: { edits: [], referenceMatch: 0.9 },
      })
      expect(result).toMatchObject({
        status: 'success',
        result: { passed: false },
      })
    })
  })
})
