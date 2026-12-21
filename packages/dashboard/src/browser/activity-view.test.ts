// @vitest-environment jsdom
/** @file Exercise accessible map controls and escaped repository labels. */
import { describe, beforeEach, afterEach, it, expect, vi } from 'vitest'
import { activityView, bindings, inspection } from './activity-view.js'
describe('activity-view.ts', () => {
  const selected = { label: '<img src=x>', rows: [] }
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)
  describe('activityView', () => {
    it('should connect the keyboard guide and the settings panel', () => {
      const view = activityView()
      expect(view.table.getAttribute('aria-describedby')).toBe('map-intro')
      expect(view.settings.getAttribute('aria-controls')).toBe(view.controls.id)
      expect(view.legend.textContent).toContain('Below normal')
    })
  })
  describe('bindings', () => {
    it('should report a missing control by selector', () => {
      expect(() => bindings(document.createElement('article'))).toThrow(
        'Missing activity control .map-settings',
      )
    })
  })
  describe('inspection', () => {
    it('should treat names as text and clear a stale comparison', () => {
      const { info } = activityView()
      inspection(info, selected, selected, 'team')
      expect(info.querySelector('img')).toBeNull()
      expect(info.textContent).toContain('Change from <img src=x>')
      inspection(info, {
        ...selected,
        label: 'a'.repeat(400),
        context: 'limited',
      })
      expect(info.textContent).not.toContain('Change from')
      expect(info.querySelector('code')?.textContent).toHaveLength(400)
    })
  })
})
