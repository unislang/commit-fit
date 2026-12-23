// @vitest-environment jsdom
/** @file Verify the persistent and keyboard-accessible time controls. */
import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest'
import { timeView } from './time-view.js'
describe('time-view.ts', () => {
  const open = vi.fn(),
    pause = vi.fn()
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
      },
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  describe('timeView', () => {
    it('should initialize monthly controls and keep the table and plot separate', () => {
      const root = document.createElement('div')
      const view = timeView(root, open, pause)
      expect(view.scale.value).toBe('Month')
      expect(view.rolling.value).toBe('3')
      expect(view.tableArea.hidden).toBe(true)
      expect(view.period.getAttribute('aria-label')).toBe('Selected period')
      expect(view.controls.nextElementSibling).toBe(view.frame)
      expect(open).toHaveBeenCalledTimes(0)
      expect(pause).toHaveBeenCalledTimes(0)
    })
  })
})
