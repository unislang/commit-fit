/** @file Test the Switch Statements pattern definition. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patternSchema } from '../pattern-schema.js'
import { switchStatements } from './switch-statements.js'

describe('switch-statements.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('switchStatements', () => {
    it('should satisfy the pattern schema', () => {
      expect(patternSchema.parse(switchStatements)).toEqual(switchStatements)
    })

    it('should anchor on a switch and measure @case by count', () => {
      const { query, measure } = switchStatements.signature
      expect(query.role).toBe('switch')
      expect(measure).toMatchObject({ kind: 'count', capture: 'case' })
    })

    it('should report from its threshold', () => {
      expect(switchStatements.threshold).toEqual({ setting: 'switchCases' })
    })

    it('should label its chart metric in both languages', () => {
      expect(switchStatements.metric).toBe('Switch cases')
      expect(switchStatements.translations.es.metric).toBe('Casos del switch')
    })
  })
})
