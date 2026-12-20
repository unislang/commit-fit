/** @file Coordinate route visibility, role selection and keyboard navigation. */
import { type Report } from '@commit-fit/domain'
import { flaggedLog, rolePicker, jump } from '../personas.js'
import { requiredElement, el } from '../element.js'
const names = {
  trends: 'Time explorer',
  health: 'Repository health',
  overview: 'Repository overview',
  changes: 'Change log',
  projects: 'Project inventory',
  reports: 'Role reports',
}

/**
 * Resolve a URL fragment without admitting prototype keys.
 * @param hash - Current document fragment.
 * @param roles - Available persona destinations.
 * @returns One of the report pages.
 */
export function currentPage(
  hash: string,
  roles: readonly { hash: string }[],
): keyof typeof names {
  if (roles.some((r) => r.hash === hash)) return 'reports'
  if (hash === flaggedLog) return 'changes'
  const id = hash.slice(1)
  const pages = [
    'overview',
    'changes',
    'projects',
    'reports',
    'health',
    'trends',
  ] as const
  return pages.find((routeId) => routeId === id) ?? 'overview'
}

/**
 * Install the common route chrome and leave page content to the application.
 * @param data - Repository snapshot.
 * @param activate - Mount the destination after setting the current route.
 * @returns Stable route controls and the initial navigation callback.
 * @throws For an invalid persona selector.
 */
export function routing(
  data: Report,
  activate: (page: keyof typeof names) => void,
) {
  const selector = requiredElement('#persona')
  if (!(selector instanceof HTMLSelectElement))
    throw Error('Missing role selector')
  const persona = selector
  const roles = rolePicker(persona, data.reporting?.views)
  if (data.portfolioMember) {
    const link = el(requiredElement('nav'), 'a', '← Portfolio')
    link.className = 'portfolio-back'
    link.href = '../../index.html'
    requiredElement('nav').prepend(link)
  }
  persona.onchange = () => {
    location.hash = persona.value || '#overview'
  }
  for (const [name, id] of [
    ['Activity map', 'exploreHome'],
    ['Timeline', 'historyCard'],
    ['Commit sizes', 'distributions'],
    ['Complexity', 'complexity-summary'],
    ['Hotspots', 'hotspots'],
    ['Contributors', 'contributors'],
  ] as const) {
    el(requiredElement('#jump'), 'button', name, 'link').onclick = () => {
      jump(requiredElement('#' + id))
    }
  }
  const reportScope = el(
    requiredElement('.heading'),
    'button',
    '',
    'report-scope',
  )
  reportScope.setAttribute('aria-controls', 'history')
  const historyBar = requiredElement('#history')
  reportScope.onclick = () => {
    historyBar.hidden = !historyBar.hidden
    reportScope.setAttribute('aria-expanded', String(!historyBar.hidden))
  }
  /**
   * Set visibility and selected role without resetting shared history filters.
   * @param page - Current page identifier.
   */
  function routeControls(page: keyof typeof names) {
    const reporting = page === 'reports'
    const folded = reporting || page === 'trends'
    reportScope.hidden = !folded
    reportScope.setAttribute('aria-expanded', 'false')
    historyBar.hidden = folded || page === 'projects' || page === 'health'
    requiredElement('.persona').hidden = !reporting && page !== 'overview'
    if (reporting)
      persona.selectedIndex = Math.max(
        1,
        roles.findIndex((r) => r.hash === location.hash) + 1,
      )
    if (page === 'overview') persona.selectedIndex = 0
  }
  /**
   * Show the selected page and move keyboard focus to its title.
   */
  function route() {
    const page = currentPage(location.hash, roles)
    const changes = page === 'changes'
    for (const id of Object.keys(names)) {
      requiredElement('#' + id).hidden = page !== id
      const link = requiredElement(
        id === 'overview' ? '#homeLink' : '#' + id + 'Link',
      )
      link.removeAttribute('aria-current')
      if (id === page) link.setAttribute('aria-current', 'page')
    }
    requiredElement('#recency').hidden = page !== 'overview'
    requiredElement('#grade').hidden = page !== 'overview' && page !== 'health'
    requiredElement('#metrics').hidden = page !== 'overview'
    requiredElement('#viewLog').hidden = changes
    routeControls(page)
    const name = location.hash === flaggedLog ? 'Flagged commits' : names[page]
    requiredElement('#title').textContent = name
    document.title = name + ' · Commit Fit'
    requiredElement('#title').focus({ preventScroll: true })
    document.documentElement.scrollTop = 0

    activate(page)
  }
  requiredElement('.skip').onclick = (event) => {
    event.preventDefault()
    requiredElement('#content').focus()
  }
  window.addEventListener('hashchange', route)

  return { roles, persona, reportScope, route }
}
