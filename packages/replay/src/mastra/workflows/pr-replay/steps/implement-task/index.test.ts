/** @file Test implement-task public exports. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import * as api from './index.js'
import { createImplementTaskStep } from './step.js'
import { implementTaskInputsSchema } from './inputs.schema.js'
import { implementTaskOutputsSchema } from './outputs.schema.js'

describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('implement-task exports', () => {
    it('should export the implement step and its contracts', () => {
      expect(api.createImplementTaskStep).toBe(createImplementTaskStep)
      expect(api.implementTaskInputsSchema).toBe(implementTaskInputsSchema)
      expect(api.implementTaskOutputsSchema).toBe(implementTaskOutputsSchema)
    })
  })
})
