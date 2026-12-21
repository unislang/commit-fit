/** @file Check language fallback and locale-aware values. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { createMessages } from './index.js'
describe('index.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('createMessages', () => {
    it('should default to English and format singular and plural messages', () => {
      const en = createMessages()
      expect(en.text('viewChanges', { count: 1 })).toBe('View 1 change')
      expect(en.text('viewChanges', { count: 2000 })).toBe('View 2,000 changes')
      expect(en.text('viewChanges', { count: 0 })).toBe('View 0 changes')
      expect(createMessages('de').locale).toBe('en')
      expect(createMessages('esoteric').locale).toBe('en')
      expect(() => en.text('viewChanges')).toThrow()
    })
    it('should format regional Spanish, preserve untrusted values and use UTC', () => {
      const es = createMessages('ES-mx')
      expect(es.text('viewChanges', { count: 1 })).toBe('Ver 1 cambio')
      expect(es.text('within', { parent: '<b>' })).toBe('Selección en <b>')
      expect(es.precise(0.125)).toMatch(/12,5\s%/u)
      expect(es.percent(0.1)).toMatch(/10\s%/u)
      expect(es.number(1.23)).toBe('1,23')
      expect(es.date(Date.UTC(2026, 0, 1))).toContain('2026')
    })
  })
})
