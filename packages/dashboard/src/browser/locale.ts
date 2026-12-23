/** @file Localize offline controls while keeping report identities, routes and stored data stable. */
import { createMessages } from '@commit-fit/i18n'
export const messages = createMessages(
  new URLSearchParams(
    typeof location === 'undefined' ? '' : location.search,
  ).get('lang'),
)
export const { text, number, percent, precise, date, locale } = messages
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
  const targets = {
    homeLink: 'overview',
    trendsLink: 'trends',
    healthLink: 'health',
    reportsLink: 'reports',
    projectsLink: 'projects',
    changesLink: 'changes',
    viewLog: 'logLink',
  } as const
  for (const [id, key] of Object.entries(targets)) {
    const node = page.getElementById(id)?.firstChild
    if (node) node.textContent = text(key)
  }
  const skip = page.querySelector('.skip')
  if (skip) skip.textContent = text('skip')
  page.querySelector('nav')?.setAttribute('aria-label', text('report'))
}
