/** @file Test compare-reference execution in isolation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { isolate } from '../isolation.fixtures.js'
import { createCompareReferenceStep } from './step.js'

describe('step.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('createCompareReferenceStep', () => {
    it('should run independently with only the declared data', async () => {
      const step = createCompareReferenceStep('test', () => [true, false])
      const run = await isolate(step).then(step).commit().createRun()
      expect(await run.start({ inputData: { edits: [] } })).toMatchObject({
        status: 'success',
        result: { referenceMatch: 0.5 },
      })
    })
  })
})
