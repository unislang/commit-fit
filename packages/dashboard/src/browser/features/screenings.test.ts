// @vitest-environment jsdom
/** @file Verify diagnostic evidence stays paired with the correct revisions across pages. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { screenings } from './screenings.js'

describe('screenings.ts', () => {
  /**
   * Click one of the matching controls when it exists.
   * @param root - Diagnostics region.
   * @param selector - CSS selector.
   * @param index - Position among the matches.
   */
  function press(root: HTMLElement, selector: string, index: number) {
    root.querySelectorAll<HTMLButtonElement>(selector)[index]?.click()
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('screenings', () => {
    it('should present five findings at a time without conflating signals and measurements', () => {
      const root = document.createElement('div')
      const select = vi.fn()
      screenings(root, [], select)
      expect(root.childElementCount).toBe(0)
      screenings(
        root,
        Array.from({ length: 6 }, (_, i) => ({
          family: 'Verification debt',
          confidence: 'Review signal',
          evidence: 'evidence ' + String(i),
          ids: [String(i)],
          action: 'Check test',
          verify: 'Rerun',
        })),
        select,
      )
      expect(root.querySelectorAll('section')).toHaveLength(5)
      press(root, '.pager button', 1)
      expect(root.querySelector('section')?.textContent).toContain('evidence 5')
      press(root, '.link', 0)
      expect(select).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ids: ['5'] }),
      )
    })
  })
})
