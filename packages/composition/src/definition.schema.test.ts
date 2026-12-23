/** @file Test composition definition validation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { definitionsSchema } from './definition.schema.js'

describe('definition.schema.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('definitionsSchema.parse', () => {
    it('should accept only nonempty declarations and local bindings', () => {
      const def = {
        kind: 'page',
        id: 'check',
        sequence: [
          'one',
          { use: 'two', as: 'other', bind: { name: 'one.text' } },
        ],
      }
      expect(definitionsSchema.parse([def])).toEqual([def])
      for (const invalid of [
        { id: 'prototype' },
        { sequence: [] },
        { sequence: [{ use: 'x', bind: { key: 'run()' } }] },
        { code: 'execute()' },
        { kind: 'step' },
      ])
        expect(
          definitionsSchema.safeParse([{ ...def, ...invalid }]).success,
        ).toBe(false)
    })
  })
})
