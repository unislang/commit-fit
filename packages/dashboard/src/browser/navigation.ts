/** @file Build persistent in-page navigation from the currently visible sections. */

import { el } from './element.js'
import { jump } from './personas.js'

/**
 * Recognize keyboard focus inside the content, other than on the content itself.
 * @param focused - Currently focused element.
 * @param main - Content region.
 * @returns Whether the element is a visibly focused descendant of the content.
 */
function keyboardFocus(focused: HTMLElement, main: HTMLElement) {
  return (
    focused !== main &&
    main.contains(focused) &&
    focused.matches(':focus-visible')
  )
}

/**
 * Keep the keyboard user's place when a responsive header or content grid reflows.
 * @param main - Content region whose focused descendant stays in view.
 */
function keepFocusVisible(main: HTMLElement) {
  const focused = document.activeElement
  if (focused instanceof HTMLElement && keyboardFocus(focused, main))
    focused.scrollIntoView({ block: 'start', inline: 'nearest' })
}

/**
 * Report whether layout hides a heading, where the browser can tell.
 * @param heading - Candidate heading.
 * @returns Whether the heading is known to be invisible.
 */
function unrendered(heading: HTMLElement) {
  return (
    typeof heading.checkVisibility === 'function' && !heading.checkVisibility()
  )
}

/**
 * Exclude headings inside hidden regions or without a rendered box.
 * @param heading - Candidate heading.
 * @returns Whether the heading can be a destination.
 */
function reachable(heading: HTMLElement) {
  return !heading.closest('[hidden]') && !unrendered(heading)
}

/**
 * Move to a destination, focusing disclosure summaries in place.
 * @param target - Target section.
 */
function visit(target: HTMLElement) {
  if (target.tagName !== 'SUMMARY') {
    jump(target)
    return
  }
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}

/**
 * Add a menu action that focuses its destination.
 * @param panel - Popover receiving the action.
 * @param label - Menu label.
 * @param target - Target section.
 */
function item(panel: HTMLElement, label: string, target: HTMLElement) {
  el(panel, 'button', label).onclick = () => {
    panel.hidePopover()
    visit(target)
  }
}

/**
 * Prefer the enclosing disclosure summary as a heading's destination.
 * @param heading - Listed heading.
 * @returns The element to focus.
 */
function destination(heading: HTMLElement) {
  const summary = heading.closest('summary')
  return summary instanceof HTMLElement ? summary : heading
}

/**
 * Rebuild the menu from the headings visible as the popover opens.
 * @param panel - Popover listing the sections.
 * @param main - Content to index.
 */
function fill(panel: HTMLElement, main: HTMLElement) {
  if (panel.matches(':popover-open')) return
  panel.replaceChildren()
  item(panel, 'Back to top', main)
  const headings = main.querySelectorAll<HTMLElement>(
    'h2, #log details[open] > summary b, .diagnostics summary b',
  )
  for (const heading of [...headings].filter(reachable))
    item(panel, heading.innerText, destination(heading))
}

/**
 * Attach a native popover with links to available headings.
 * @param header - Sticky header region.
 * @param main - Content to index.
 */
export function pageNavigation(header: HTMLElement, main: HTMLElement) {
  window.addEventListener('resize', () => {
    keepFocusVisible(main)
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
    fill(panel, main)
  })
}
