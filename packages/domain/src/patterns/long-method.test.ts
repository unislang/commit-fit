/** @file Test the Long Method pattern definition. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patternSchema } from '../pattern-schema.js'
import { longMethod } from './long-method.js'

describe('long-method.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('longMethod', () => {
    it('should satisfy the pattern schema', () => {
      expect(patternSchema.parse(longMethod)).toEqual(longMethod)
    })

    it('should anchor on a function and measure @function by span', () => {
      const { query, measure } = longMethod.signature
      expect(query.role).toBe('function')
      expect(measure).toMatchObject({ kind: 'span', capture: 'function' })
    })

    it('should report from its threshold', () => {
      expect(longMethod.threshold).toEqual({ setting: 'longMethodLines' })
    })

    it('should label its chart metric in both languages', () => {
      expect(longMethod.metric).toBe('Method length in lines')
      expect(longMethod.translations.es.metric).toBe(
        'Longitud del método en líneas',
      )
    })
  })
})
