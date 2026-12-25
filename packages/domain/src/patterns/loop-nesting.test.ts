/** @file Test the Loop nesting pattern definition. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patternSchema } from '../pattern-schema.js'
import { loopNesting } from './loop-nesting.js'

describe('loop-nesting.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('loopNesting', () => {
    it('should satisfy the pattern schema', () => {
      expect(patternSchema.parse(loopNesting)).toEqual(loopNesting)
    })

    it('should anchor on a loop and measure @loop by depth', () => {
      const { query, measure } = loopNesting.signature
      expect(query.role).toBe('loop')
      expect(measure).toMatchObject({ kind: 'depth', capture: 'loop' })
    })

    it('should report from its threshold', () => {
      expect(loopNesting.threshold).toEqual({ value: 2 })
    })

    it('should label its chart metric in both languages', () => {
      expect(loopNesting.metric).toBe('Nested loop levels')
      expect(loopNesting.translations.es.metric).toBe(
        'Niveles de bucles anidados',
      )
    })
  })
})
