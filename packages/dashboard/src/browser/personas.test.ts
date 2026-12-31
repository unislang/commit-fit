// @vitest-environment jsdom
/** @file Test role presets and focus behavior. */

import { describe, it, vi, expect } from 'vitest'
import { rolePicker, jump } from './personas.js'

describe('personas.ts', () => {
  describe('rolePicker', () => {
    it('should offer default and configured roles and focus the requested section', () => {
      const select = document.createElement('select')
      const entries = rolePicker(select, [
        { name: 'QA', description: 'Inspect quality', panels: ['work'] },
      ])
      expect(entries.at(-1)?.title).toBe('QA')
      expect(select.options[1]?.text).toBe('Project manager')
      document.body.append(select)
      select.scrollIntoView = vi.fn()
      jump(select)
      expect(document.activeElement).toBe(select)
    })
  })
})
