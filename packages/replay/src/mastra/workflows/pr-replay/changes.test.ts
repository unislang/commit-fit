/** @file Test trial snapshot reconstruction. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { applyEdits } from './changes.js'

describe('changes.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('applyEdits', () => {
    it('should materialize only distinct allowed edits without modifying the base', () => {
      const initial = new Map([
        ['old', 'remove'],
        ['readonly', 'check'],
      ])
      const editable = ['app.ts', 'old']
      const add = { path: 'app.ts', content: '' }
      expect([
        ...applyEdits(initial, editable, [add, { path: 'old', content: null }]),
      ]).toEqual([
        ['readonly', 'check'],
        ['app.ts', ''],
      ])
      for (const edits of [
        [add, add],
        [{ path: 'readonly', content: null }],
        [{ path: 'old', content: 'remove' }],
        [{ path: 'app.ts', content: null }],
      ])
        expect(() => applyEdits(initial, editable, edits)).toThrow('distinct')
      expect([...initial]).toEqual([
        ['old', 'remove'],
        ['readonly', 'check'],
      ])
    })
  })
})
