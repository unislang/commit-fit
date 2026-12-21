// @vitest-environment jsdom
/** @file Test section links and keyboard navigation. */

import { describe, beforeEach, afterEach, it, vi, expect } from 'vitest'
import { pageNavigation } from './navigation.js'
import { ok as assertFixture } from 'node:assert/strict'

describe('navigation.ts', () => {
  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('pageNavigation', () => {
    it('should build section jumps from the active page and focuses the selected destination', () => {
      const main = document.createElement('main'),
        header = document.createElement('header')
      document.body.replaceChildren(header, main)
      main.innerHTML =
        '<h2>Visible</h2><section hidden><h2>Hidden</h2></section><div class="diagnostics"><details><summary><b>Check</b></summary></details></div>'
      const suppressed = document.createElement('h2')
      suppressed.textContent = 'Hidden by empty state'
      suppressed.checkVisibility = () => false
      main.append(suppressed)
      pageNavigation(header, main)
      const panel = header.querySelector('div')
      assertFixture(panel)
      panel.matches = vi
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(true)
      panel.hidePopover = vi.fn()
      HTMLElement.prototype.scrollIntoView = vi.fn()
      panel.dispatchEvent(new Event('beforetoggle'))
      panel.dispatchEvent(new Event('beforetoggle'))
      const choices = panel.querySelectorAll('button')
      expect(choices).toHaveLength(3)
      choices[1]?.click()
      expect(document.activeElement).toBe(main.querySelector('h2'))
      choices[2]?.click()
      const summary = main.querySelector('summary')
      expect(document.activeElement).toBe(summary)
      const reveal = vi.fn()
      assertFixture(summary)
      summary.scrollIntoView = reveal
      summary.matches = vi.fn().mockReturnValueOnce(true).mockReturnValue(false)
      window.dispatchEvent(new Event('resize'))
      expect(reveal).toHaveBeenCalledExactlyOnceWith({
        block: 'start',
        inline: 'nearest',
      })
      window.dispatchEvent(new Event('resize'))
      expect(reveal).toHaveBeenCalledTimes(1)
      main.tabIndex = -1
      main.scrollIntoView = reveal
      main.focus()
      window.dispatchEvent(new Event('resize'))
      expect(reveal).toHaveBeenCalledTimes(1)
    })
  })
})
