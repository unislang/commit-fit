/** @file Render a sortable multi-repository overview with links to individual dashboards. */

import { portfolioCoverage } from './portfolio-coverage.js'
import type { Portfolio, PortfolioRepository } from '@commit-fit/domain'
import { paginate } from './pagination.js'
import { el } from './element.js'
import { rolePicker } from './personas.js'

type Order = (a: PortfolioRepository, b: PortfolioRepository) => number
type Focus = (row: PortfolioRepository) => boolean

/** Controls, regions and data shared by every redraw. */
interface View {
  rows: PortfolioRepository[]
  roles: HTMLSelectElement
  coverage: ReturnType<typeof portfolioCoverage>
  owner: HTMLSelectElement
  search: HTMLInputElement
  sort: HTMLSelectElement
  focus: HTMLSelectElement
  totals: HTMLElement
  status: HTMLElement
  controls: HTMLElement
  grid: HTMLElement
}

const sortNames = [
  'Flagged commits',
  'Latest activity',
  'Repository name',
  'Lines changed',
  'Flagged share',
]
const focusNames = [
  'All repositories',
  'Needs review',
  'Unknown checks',
  'Dependabot configured',
  'Older Dependabot keys',
  'Changed checks',
]

/**
 * Compute the flagged share with a safe denominator.
 * @param row - Repository summary.
 * @returns Fraction of scanned commits carrying findings.
 */
function shareOf(row: PortfolioRepository) {
  return row.flagged / Math.max(1, row.commits)
}

/**
 * Read the latest activity date, ordering unknown activity last.
 * @param row - Repository summary.
 * @returns ISO date or an empty string.
 */
function recency(row: PortfolioRepository) {
  return row.last ?? ''
}

/**
 * Rank repositories with the most flagged commits first.
 * @param a - First repository.
 * @param b - Second repository.
 * @returns Negative when the first repository leads.
 */
function byFlagged(a: PortfolioRepository, b: PortfolioRepository) {
  return b.flagged - a.flagged
}

/** Orderings by sort option index; other options rank by flagged commits. */
const orders = new Map<number, Order>([
  [1, (a, b) => recency(b).localeCompare(recency(a))],
  [2, (a, b) => a.name.localeCompare(b.name)],
  [3, (a, b) => b.lines - a.lines],
  [4, (a, b) => shareOf(b) - shareOf(a)],
])

/**
 * Read recorded checks, treating an unscanned repository as having none.
 * @param row - Repository inventory row.
 * @returns Recorded checks.
 */
function checksOf(row: PortfolioRepository) {
  return row.checks ?? []
}

/**
 * Test whether any recorded check has a status.
 * @param row - Repository inventory row.
 * @param status - Check status to look for.
 * @param id - Restrict the test to one check.
 * @returns Whether a matching check exists.
 */
function hasCheck(row: PortfolioRepository, status: string, id?: string) {
  return checksOf(row)
    .filter((c) => id === undefined || c.id === id)
    .some((c) => c.status === status)
}

/** Review focuses by option index; other options keep every repository. */
const focuses = new Map<number, Focus>([
  [1, (row) => hasCheck(row, 'review')],
  [2, (row) => hasCheck(row, 'unknown')],
  [3, (row) => Boolean(row.automation?.dependabot.length)],
  [4, (row) => hasCheck(row, 'review', 'older-dependabot-keys')],
  [5, (row) => Boolean(row.healthChange?.changes.length)],
])

/**
 * Apply one review focus without coupling selection to rendering.
 * @param row - Repository inventory row.
 * @param index - Selected focus option.
 * @returns Whether the repository belongs to this view.
 */
function focusMatches(row: PortfolioRepository, index: number) {
  const focus = focuses.get(index)
  return focus ? focus(row) : true
}

/**
 * Append a labeled select offering fixed choices.
 * @param filters - Filter bar.
 * @param label - Visible control name.
 * @param names - Option captions in index order.
 * @returns The mounted select.
 */
function choice(filters: HTMLElement, label: string, names: string[]) {
  const select = el(el(filters, 'label', label), 'select')
  for (const name of names) select.add(new Option(name))
  return select
}

/**
 * Mount the filter controls and the coverage summary that follows them.
 * @param root - Main dashboard region.
 * @param portfolio - Validated portfolio data.
 * @returns Filter controls and the coverage renderer.
 */
function filterBar(root: HTMLElement, portfolio: Portfolio) {
  const filters = el(root, 'div', undefined, 'portfolio-filters')
  const coverage = portfolioCoverage(root, portfolio)
  const owner = el(el(filters, 'label', 'Organization or owner'), 'select')
  owner.add(new Option('All owners', ''))
  for (const value of coverage.owners) owner.add(new Option(value))
  const search = el(el(filters, 'label', 'Find a repository'), 'input')
  search.type = 'search'
  const sort = choice(filters, 'Sort by', sortNames)
  const focus = choice(filters, 'Health focus', focusNames)
  return { coverage, owner, search, sort, focus }
}

/**
 * Mount the totals, status line, pager and card grid.
 * @param root - Main dashboard region.
 * @returns Regions refreshed by each redraw.
 */
function resultRegions(root: HTMLElement) {
  const totals = el(root, 'dl', undefined, 'portfolio-totals')
  const status = el(root, 'p', undefined, 'question')
  status.setAttribute('role', 'status')
  el(
    root,
    'small',
    'Totals count commits in each repository, including merges. Select a repository to open the chosen view.',
  )
  const controls = el(root, 'div')
  const grid = el(root, 'div', undefined, 'plots portfolio-list')
  return { totals, status, controls, grid }
}

/**
 * Apply the organization filter.
 * @param row - Repository summary.
 * @param owner - Owner filter or empty for all.
 * @returns Whether the repository belongs to the selected owner.
 */
function owned(row: PortfolioRepository, owner: string) {
  return !owner || owner === row.owner
}

/**
 * Select and order the repositories matching every active filter.
 * @param view - Controls and data.
 * @returns Matching repositories in the chosen order.
 */
function selected(view: View) {
  const owner = view.owner.value
  const query = view.search.value.trim().toLowerCase()
  const focus = view.focus.selectedIndex
  const matches = view.rows.filter(
    (r) =>
      focusMatches(r, focus) &&
      owned(r, owner) &&
      (r.owner + '/' + r.name).toLowerCase().includes(query),
  )
  return matches.sort(orders.get(view.sort.selectedIndex) ?? byFlagged)
}

/**
 * Append labeled figures to a description list.
 * @param list - Description list.
 * @param figures - Captions with their counts.
 */
function definitions(
  list: HTMLElement,
  figures: (readonly [string, number])[],
) {
  for (const [label, value] of figures) {
    const item = el(list, 'div')
    el(item, 'dt', label)
    el(item, 'dd', value.toLocaleString())
  }
}

/**
 * Refresh aggregate totals, coverage and visible repository cards.
 * @param view - Controls, regions and data.
 */
function draw(view: View) {
  view.coverage.render(view.owner.value)
  const matches = selected(view)
  view.totals.replaceChildren()
  definitions(view.totals, [
    ['Owners', new Set(matches.map((r) => r.owner)).size],
    ['Repositories', matches.length],
    ['Commits', matches.reduce((n, r) => n + r.commits, 0)],
    ['Flagged commits', matches.reduce((n, r) => n + r.flagged, 0)],
  ])
  view.status.textContent = matches.length
    ? String(matches.length) + ' matching repositories'
    : 'No matching repositories. Try a different owner or search.'
  paginate(view.controls, matches, 'repositories', { size: 12 }, (page) => {
    view.grid.replaceChildren()
    for (const row of page) repositoryCard(view.grid, row, view.roles.value)
  })
}

/**
 * Describe when and how completely a repository was scanned.
 * @param row - Repository summary.
 * @returns Last activity, revision and any scan limit.
 */
function activity(row: PortfolioRepository) {
  const last = row.last
    ? 'Last change ' + row.last.slice(0, 10)
    : 'Activity unknown'
  const limit = row.limited ? ' · Limited scan' : ''
  return last + ' · ' + row.head.slice(0, 9) + limit
}

/**
 * Show how much of a repository's history carries findings.
 * @param card - Repository container.
 * @param row - Repository summary.
 */
function flaggedShare(card: HTMLElement, row: PortfolioRepository) {
  const meter = el(card, 'div', undefined, 'flag-share')
  const share = shareOf(row)
  el(meter, 'i').style.width = String(100 * share) + '%'
  el(
    card,
    'small',
    row.commits
      ? String(Math.round(share * 100)) + '% of commits flagged'
      : 'No commits',
  )
}

/**
 * Populate one card from the active page.
 * @param grid - Card grid.
 * @param row - Repository summary.
 * @param role - Role hash carried into the repository link.
 */
function repositoryCard(
  grid: HTMLElement,
  row: PortfolioRepository,
  role: string,
) {
  const card = el(grid, 'article')
  const title = el(card, 'h2')
  el(title, 'a', row.owner + '/' + row.name).href =
    'repositories/' + row.key + '/index.html' + role
  if (row.branch) el(title, 'small', ' · ' + row.branch)
  el(card, 'small', activity(row))
  definitions(el(card, 'dl'), [
    ['Commits', row.commits],
    ['Flagged', row.flagged],
    ['Lines changed', row.lines],
    ['Contributors', row.contributors],
  ])
  flaggedShare(card, row)
  healthSummary(card, row)
}

/**
 * Restore the role named by the address and keep the picker in step.
 * @param roles - Shared role selector.
 */
function restoreRole(roles: HTMLSelectElement) {
  const views = rolePicker(roles)
  if (views.some((view) => view.hash === location.hash))
    roles.value = location.hash
}

/**
 * Bind owner, role and ordering controls to repository cards.
 * @param root - Main dashboard region.
 * @param roles - Shared role selector.
 * @param portfolio - Validated portfolio data.
 */
export function showPortfolio(
  root: HTMLElement,
  roles: HTMLSelectElement,
  portfolio: Portfolio,
) {
  restoreRole(roles)
  const view: View = {
    rows: portfolio.repositories,
    roles,
    ...filterBar(root, portfolio),
    ...resultRegions(root),
  }
  /**
   * Redraw after any control changes.
   */
  const redraw = () => {
    draw(view)
  }
  const { owner, search, sort, focus } = view
  for (const control of [owner, search, sort, focus, roles])
    control.oninput = redraw
  redraw()
}

/**
 * Link the recorded grade to the repository's health view.
 * @param card - Repository container.
 * @param row - Repository metrics.
 */
function gradeLink(card: HTMLElement, row: PortfolioRepository) {
  if (!row.grade) return
  const { letter, confidence, windowDays } = row.grade
  const grade = el(
    card,
    'a',
    'Grade · ' +
      letter +
      ' · ' +
      confidence +
      ' confidence · ' +
      String(windowDays) +
      ' days',
    'portfolio-health',
  )
  grade.href = 'repositories/' + row.key + '/index.html#health'
  grade.setAttribute(
    'aria-label',
    grade.textContent + ' for ' + row.owner + '/' + row.name,
  )
}

/**
 * Count checks needing review or lacking measurements, linked to their detail.
 * @param card - Repository container.
 * @param row - Repository metrics.
 */
function checksLink(card: HTMLElement, row: PortfolioRepository) {
  const review = String(countStatus(row, 'review'))
  const unknown = String(countStatus(row, 'unknown'))
  const link = el(
    card,
    'a',
    'Health · ' + review + ' for review · ' + unknown + ' unknown',
    'portfolio-health',
  )
  link.href = 'repositories/' + row.key + '/index.html#health'
  link.setAttribute(
    'aria-label',
    link.textContent + ' for ' + row.owner + '/' + row.name,
  )
}

/**
 * Count recorded checks with one status.
 * @param row - Repository metrics.
 * @param status - Check status to count.
 * @returns Number of matching checks.
 */
function countStatus(row: PortfolioRepository, status: string) {
  return checksOf(row).filter((c) => c.status === status).length
}

/**
 * Note how many checks changed since the previous scan.
 * @param card - Repository container.
 * @param row - Repository metrics and optional prior comparison.
 */
function changeNote(card: HTMLElement, row: PortfolioRepository) {
  if (!row.healthChange) return
  el(
    card,
    'small',
    String(row.healthChange.changes.length) +
      ' checks changed since ' +
      row.healthChange.previousScan.slice(0, 10),
  )
}

/**
 * Summarize the workflow inventory and Dependabot configuration.
 * @param card - Repository container.
 * @param row - Repository metrics and optional automation inventory.
 */
function automationNote(card: HTMLElement, row: PortfolioRepository) {
  if (!row.automation) return
  el(
    card,
    'small',
    String(row.automation.workflows.length) +
      ' workflows · ' +
      (row.automation.dependabot.length
        ? 'Dependabot configured'
        : 'No Dependabot configuration detected'),
  )
}

/**
 * Link the repository health summary to its recorded checks and workflow inventory.
 * @param card - Repository container.
 * @param row - Repository metrics and optional prior comparison.
 */
function healthSummary(card: HTMLElement, row: PortfolioRepository) {
  gradeLink(card, row)
  if (!row.checks) return
  checksLink(card, row)
  changeNote(card, row)
  automationNote(card, row)
}
