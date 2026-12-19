/** @file Consume offline history blocks while keeping the loading screen responsive. */

import type { Report } from '@commit-fit/domain'
import { readHistory } from '../history.js'
import { requiredElement } from './element.js'

/**
 * Release each script once its text has been acquired.
 * @returns Block payloads in document order.
 */
function* blocks() {
  for (const script of document.querySelectorAll('script[data-history]')) {
    const text = script.textContent
    script.remove()
    script.textContent = ''
    yield text
  }
}

/**
 * Load the complete index before exposing aggregate counts.
 * @param header - Versioned report metadata.
 * @param ready - Receives the report after every block is accounted for.
 * @returns A promise resolving after the report or a failure notice is displayed.
 * @throws If the template lacks its main region.
 */
export async function loadHistory(
  header: unknown,
  ready: (report: Report) => void,
) {
  const main = requiredElement('main')
  const message = document.createElement('p')
  message.setAttribute('role', 'status')
  message.className = 'wrap'
  message.textContent = 'Opening commit history…'
  main.before(message)
  main.hidden = true
  let last = performance.now()
  try {
    const report = await readHistory(header, blocks(), (loaded, total) => {
      if (performance.now() - last < 12) return undefined
      message.textContent =
        'Opening ' +
        loaded.toLocaleString() +
        ' of ' +
        total.toLocaleString() +
        ' commits…'
      last = performance.now()
      return new Promise<void>((resolve) => {
        window.setTimeout(resolve, 0)
      })
    })
    main.hidden = false
    ready(report)
    message.remove()
  } catch {
    main.hidden = true
    message.setAttribute('role', 'alert')
    message.textContent =
      'Unable to open this history. Regenerate the report from the repository snapshot.'
  }
}
