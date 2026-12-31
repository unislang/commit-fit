/** @file Test score-acceptance public exports. */

import { describe, it, expect } from 'vitest'
import * as api from './index.js'
import { createScoreAcceptanceStep } from './step.js'
import { scoreAcceptanceInputsSchema } from './inputs.schema.js'
import { scoreAcceptanceOutputsSchema } from './outputs.schema.js'

describe('index.ts', () => {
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
