/** @file Localize offline controls while keeping report identities, routes and stored data stable. */
import { createMessages } from '@commit-fit/i18n'
export const messages = createMessages(
  new URLSearchParams(
    typeof location === 'undefined' ? '' : location.search,
  ).get('lang'),
)
export const { text, number, percent, precise, date, locale } = messages
const targets = {
  homeLink: 'overview',
  trendsLink: 'trends',
  healthLink: 'health',
  reportsLink: 'reports',
  projectsLink: 'projects',
  changesLink: 'changes',
  viewLog: 'logLink',
} as const
/**
 * Replace the text of a static message target when the shell provides it.
 * @param node - Element or leading text node holding the message.
 * @param message - Localized text.
 */
function caption(node: Node | null | undefined, message: string) {
  if (node) node.textContent = message
}
/**
 * Find the text that precedes any count or icon inside a link.
 * @param page - Dashboard document.
 * @param id - Link identifier.
 * @returns Leading node, when the link exists and has content.
 */
function leading(page: Document, id: string) {
  return page.getElementById(id)?.firstChild
}
/**
 * Localize the navigation links, skip link and navigation label.
 * @param page - Dashboard document with static message targets.
 */
function translate(page: Document) {
  for (const [id, key] of Object.entries(targets))
    caption(leading(page, id), text(key))
  caption(page.querySelector('.skip'), text('skip'))
  page.querySelector('nav')?.setAttribute('aria-label', text('report'))
}
/**
 * Bind the offline language picker to a full reload that preserves the current page.
 * @param page - Dashboard document with static message targets.
 * @param navigate - Open the localized report URL.
 */
export function languagePicker(
  page: Document,
  navigate: (url: string) => void,
) {
  page.documentElement.lang = locale
  const selector = page.querySelector<HTMLSelectElement>('#reportLocale')
  if (!selector) return
  selector.value = locale
  selector.onchange = () => {
    const url = new URL(page.URL)
    url.searchParams.set('lang', selector.value)
    navigate(url.href)
  }
  translate(page)
}
