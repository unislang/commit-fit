/** @file Coordinate route visibility, role selection and keyboard navigation. */
import { type Report } from '@commit-fit/domain'
import { flaggedLog, rolePicker, jump } from '../personas.js'
import { requiredElement, el } from '../element.js'
import { text } from '../locale.js'
const names = {
  trends: text('trends'),
  health: text('repositoryHealth'),
  overview: text('repositoryOverview'),
  changes: text('changes'),
  projects: text('projectInventory'),
  reports: text('reports'),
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
  return pageById(hash.slice(1))
}

const pages = [
  'overview',
  'changes',
  'projects',
  'reports',
  'health',
  'trends',
] as const
const foldedPages = new Set<string>(['reports', 'trends'])
const unscopedPages = new Set<string>([...foldedPages, 'projects', 'health'])
const personaPages = new Set<string>(['reports', 'overview'])
const gradePages = new Set<string>(['overview', 'health'])

/**
 * Match a fragment identifier to a known page.
 * @param id - Fragment without its leading hash.
 * @returns The matching page, or the overview for anything else.
 */
function pageById(id: string) {
  return pages.find((routeId) => routeId === id) ?? 'overview'
}

/**
 * Require the role selector in the template.
 * @returns The native persona select.
 * @throws If the role selector is malformed.
 */
function personaSelect() {
  const selector = requiredElement('#persona')
  if (!(selector instanceof HTMLSelectElement))
    throw Error('Missing role selector')
  return selector
}

/** Offer a way back to the portfolio at the start of the navigation. */
function portfolioLink() {
  const link = el(requiredElement('nav'), 'a', '← Portfolio')
  link.className = 'portfolio-back'
  link.href = '../../index.html'
  requiredElement('nav').prepend(link)
}

/**
 * Bind role choices and the optional portfolio link.
 * @param data - Repository snapshot.
 * @returns Persona selector and role destinations.
 * @throws If the role selector is malformed.
 */
function roleControls(data: Report) {
  const persona = personaSelect()
  const roles = rolePicker(persona, data.reporting?.views)
  if (data.portfolioMember) portfolioLink()
  persona.onchange = () => {
    location.hash = persona.value || '#overview'
  }

  return { persona, roles }
}
/** Install keyboard-accessible overview shortcuts. */
function installJumps() {
  for (const [name, id] of [
    [text('activity'), 'exploreHome'],
    [text('timelineJump'), 'historyCard'],
    [text('sizesJump'), 'distributions'],
    [text('complexityJump'), 'complexity-summary'],
    [text('hotspotsJump'), 'hotspots'],
    [text('Contributors'), 'contributors'],
  ] as const) {
    el(requiredElement('#jump'), 'button', name, 'link').onclick = () => {
      jump(requiredElement('#' + id))
    }
  }
}
/**
 * Bind the scope toggle without resetting the shared selection.
 * @param persona - Role selector.
 * @param roles - Role destinations.
 * @returns History controls and their route updater.
 */
function scopeControls(
  persona: HTMLSelectElement,
  roles: ReturnType<typeof rolePicker>,
) {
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
    reportScope.hidden = !foldedPages.has(page)
    reportScope.setAttribute('aria-expanded', 'false')
    historyBar.hidden = unscopedPages.has(page)
    requiredElement('.persona').hidden = !personaPages.has(page)
    if (page === 'reports')
      persona.selectedIndex = Math.max(
        1,
        roles.findIndex((r) => r.hash === location.hash) + 1,
      )
    if (page === 'overview') persona.selectedIndex = 0
  }

  return { reportScope, routeControls }
}
/**
 * Synchronize visible regions and current-page indicators.
 * @param page - Destination route.
 */
function showPage(page: keyof typeof names) {
  for (const id of Object.keys(names)) {
    requiredElement('#' + id).hidden = page !== id
    const link = pageLink(id)
    link.removeAttribute('aria-current')
    if (id === page) link.setAttribute('aria-current', 'page')
  }
  requiredElement('#recency').hidden = page !== 'overview'
  requiredElement('#grade').hidden = !gradePages.has(page)
  requiredElement('#metrics').hidden = page !== 'overview'
  requiredElement('#viewLog').hidden = page === 'changes'
}
/**
 * Locate the navigation link of a page.
 * @param id - Page identifier.
 * @returns The link, with the overview using the home link.
 * @throws If the link is missing from the template.
 */
function pageLink(id: string) {
  return requiredElement(id === 'overview' ? '#homeLink' : '#' + id + 'Link')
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
  const { persona, roles } = roleControls(data)
  installJumps()
  const { reportScope, routeControls } = scopeControls(persona, roles)
  /**
   * Show the selected page and move keyboard focus to its title.
   */
  function route() {
    const page = currentPage(location.hash, roles)
    showPage(page)
    routeControls(page)
    const name =
      location.hash === flaggedLog ? text('Flagged commits') : names[page]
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
