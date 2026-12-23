/** @file Build persistent in-page navigation from the currently visible sections. */

import { el } from './element.js'
import { jump } from './personas.js'

/**
 * Attach a native popover with links to available headings.
 * @param header - Sticky header region.
 * @param main - Content to index.
 */
export function pageNavigation(header: HTMLElement, main: HTMLElement) {
  // Keep the keyboard user's place when a responsive header or content grid reflows.
  window.addEventListener('resize', () => {
    const focused = document.activeElement
    if (
      focused instanceof HTMLElement &&
      focused !== main &&
      main.contains(focused) &&
      focused.matches(':focus-visible')
    )
      focused.scrollIntoView({ block: 'start', inline: 'nearest' })
  })
  const trigger = el(header, 'button', 'On this page', 'section-trigger')
  const panel = el(header, 'div', undefined, 'section-menu')
  panel.id = 'sections'
  panel.setAttribute('popover', 'auto')
  panel.setAttribute('role', 'group')
  panel.setAttribute('aria-label', 'Page sections')
  trigger.setAttribute('popovertarget', panel.id)
  trigger.setAttribute('aria-controls', panel.id)
  panel.addEventListener('beforetoggle', () => {
    if (panel.matches(':popover-open')) return
    panel.replaceChildren()
    /**
     * Add a menu action that focuses its destination.
     * @param label - Menu label.
     * @param target - Target section.
     */
    function item(label: string, target: HTMLElement) {
      el(panel, 'button', label).onclick = () => {
        panel.hidePopover()
        if (target.tagName === 'SUMMARY') {
          target.focus({ preventScroll: true })
          target.scrollIntoView({ block: 'start' })
        } else jump(target)
      }
    }
    item('Back to top', main)
    const headings = main.querySelectorAll<HTMLElement>(
      'h2, #log details[open] > summary b, .diagnostics summary b',
    )
    for (const heading of headings) {
      if (
        heading.closest('[hidden]') ||
        (typeof heading.checkVisibility === 'function' &&
          !heading.checkVisibility())
      )
        continue
      const summary = heading.closest('summary')
      if (summary instanceof HTMLElement) item(heading.innerText, summary)
      else item(heading.innerText, heading)
    }
  })
}
