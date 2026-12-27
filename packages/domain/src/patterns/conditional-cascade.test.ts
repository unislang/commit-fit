/** @file Test the Conditional cascade pattern definition. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patternSchema } from '../pattern-schema.js'
import { conditionalCascade } from './conditional-cascade.js'

describe('conditional-cascade.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('conditionalCascade', () => {
    it('should satisfy the pattern schema', () => {
      expect(patternSchema.parse(conditionalCascade)).toEqual(
        conditionalCascade,
      )
    })

    it('should anchor on a conditional and count its @branch children', () => {
      const { query, measure } = conditionalCascade.signature
      expect(query).toMatchObject({
        role: 'conditional',
        children: [{ role: 'branch', quantifier: '*' }],
      })
      expect(measure).toEqual({ kind: 'count', capture: 'branch' })
    })

    it('should report from its threshold', () => {
      expect(conditionalCascade.threshold).toEqual({
        setting: 'cascadeBranches',
      })
    })

    it('should label its chart metric in both languages', () => {
      expect(conditionalCascade.metric).toBe('Chained branches')
      expect(conditionalCascade.translations.es.metric).toBe(
        'Ramas encadenadas',
      )
    })
  })
})
