/** @file Test score-acceptance public exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'
import { createScoreAcceptanceStep } from './step.js'
import { scoreAcceptanceInputsSchema } from './inputs.schema.js'
import { scoreAcceptanceOutputsSchema } from './outputs.schema.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('score-acceptance exports', () => {
    it('should expose only the score-acceptance factory and its contracts', () => {
      expect({ ...api }).toEqual({
        createScoreAcceptanceStep,
        scoreAcceptanceInputsSchema,
        scoreAcceptanceOutputsSchema,
      })
    })
  })
})
