/** @file Test score-acceptance execution in isolation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { isolate } from '../isolation.fixtures.js'
import { createScoreAcceptanceStep } from './step.js'

describe('step.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('createScoreAcceptanceStep', () => {
    it('should run independently with only the declared data', async () => {
      const step = createScoreAcceptanceStep('test')
      const run = await isolate(step).then(step).commit().createRun()
      const result = await run.start({
        inputData: { changed: false, completed: true, passed: true },
      })
      expect(result).toMatchObject({
        status: 'success',
        result: { acceptance: 0 },
      })
    })
  })
})
