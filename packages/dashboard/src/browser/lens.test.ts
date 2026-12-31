// @vitest-environment jsdom
/** @file Test the concern chooser's buttons, pressed state and selection. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConcernKey } from '@commit-fit/reporting'
import { drawLens } from './lens.js'

describe('lens.ts', () => {
  beforeEach(vi.clearAllMocks)
  afterEach(vi.restoreAllMocks)

  describe('drawLens', () => {
    it('should offer every concern and mark the followed one', () => {
      const root = document.createElement('div')

      drawLens(root, 'findings', vi.fn())

      const buttons = [...root.querySelectorAll('button')]
      expect(buttons.map((button) => button.textContent.trim())).toEqual([
        'Complexity',
        'Review findings',
        'Corrective work',
        'Untested changes',
        'Change volume',
      ])
      expect(
        buttons.map((button) => button.getAttribute('aria-pressed')),
      ).toEqual(['false', 'true', 'false', 'false', 'false'])
      expect(root.querySelector('.lens-label')?.textContent).toMatch(
        /Follow one concern/,
      )
    })

    it('should report the chosen concern and update in place', () => {
      const root = document.createElement('div')
      const choose = vi.fn<(key: ConcernKey) => void>()
      drawLens(root, 'complexity', choose)

      root.querySelector<HTMLElement>('[data-concern=churn]')?.click()
      drawLens(root, 'churn', choose)

      expect(choose).toHaveBeenCalledExactlyOnceWith('churn')
      expect(root.querySelectorAll('button')).toHaveLength(5)
      expect(
        root
          .querySelector('[data-concern=churn]')
          ?.getAttribute('aria-pressed'),
      ).toBe('true')
    })
  })
})
