/** @file Test the Nested conditionals pattern definition. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patternSchema } from '../pattern-schema.js'
import { nestedConditionals } from './nested-conditionals.js'

describe('nested-conditionals.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('nestedConditionals', () => {
    it('should satisfy the pattern schema', () => {
      expect(patternSchema.parse(nestedConditionals)).toEqual(
        nestedConditionals,
      )
    })

    it('should anchor on a conditional and measure @conditional by depth', () => {
      const { query, measure } = nestedConditionals.signature
      expect(query.role).toBe('conditional')
      expect(measure).toMatchObject({ kind: 'depth', capture: 'conditional' })
    })

    it('should report from its threshold', () => {
      expect(nestedConditionals.threshold).toEqual({
        setting: 'nestedConditions',
      })
    })

    it('should label its chart metric in both languages', () => {
      expect(nestedConditionals.metric).toBe('Conditional levels')
      expect(nestedConditionals.translations.es.metric).toBe(
        'Niveles de condicionales',
      )
    })
  })
})
