/** @file Test implement-task result validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { implementTaskOutputsSchema } from './outputs.schema.js'

describe('outputs.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('implementTaskOutputsSchema.parse', () => {
    it('should preserve unknown usage and nullable measurements', () => {
      const result = {
        variant: 'candidate',
        changed: true,
        completed: true,
        tools: { writeFile: 1 },
        failures: [],
        modelCalls: 2,
        toolCalls: 1,
        elapsedMs: 42,
        inputTokens: 0,
        outputTokens: 0,
        tokens: null,
        edits: [{ path: 'removed', content: null }],
      }
      expect(implementTaskOutputsSchema.parse(result)).toEqual(result)
      for (const invalid of [
        { tools: { writeFile: -1 } },
        { tokens: 1.5 },
        { edits: [{ path: 'x' }] },
      ])
        expect(
          implementTaskOutputsSchema.safeParse({ ...result, ...invalid })
            .success,
        ).toBe(false)
    })
  })
})
