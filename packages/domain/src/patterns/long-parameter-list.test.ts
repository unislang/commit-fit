/** @file Test the Long Parameter List pattern definition. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patternSchema } from '../pattern-schema.js'
import { longParameterList } from './long-parameter-list.js'

describe('long-parameter-list.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('longParameterList', () => {
    it('should satisfy the pattern schema', () => {
      expect(patternSchema.parse(longParameterList)).toEqual(longParameterList)
    })

    it('should anchor on a function and measure @parameter by count', () => {
      const { query, measure } = longParameterList.signature
      expect(query.role).toBe('function')
      expect(measure).toMatchObject({ kind: 'count', capture: 'parameter' })
    })

    it('should report from its threshold', () => {
      expect(longParameterList.threshold).toEqual({
        setting: 'maxParameters',
        offset: 1,
      })
    })

    it('should have no chart metric in either language', () => {
      expect('metric' in longParameterList).toBe(false)
      expect('metric' in longParameterList.translations.es).toBe(false)
    })
  })
})
