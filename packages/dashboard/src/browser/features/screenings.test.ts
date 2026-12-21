// @vitest-environment jsdom
/** @file Verify diagnostic evidence stays paired with the correct revisions across pages. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { screenings } from './screenings.js'

describe('screenings.ts', () => {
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
      root.querySelectorAll<HTMLButtonElement>('.pager button')[1]?.click()
      expect(root.querySelector('section')?.textContent).toContain('evidence 5')
      root.querySelector<HTMLButtonElement>('.link')?.click()
      expect(select).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ ids: ['5'] }),
      )
    })
  })
})
