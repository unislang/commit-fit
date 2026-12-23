/** @file Render a sortable multi-repository overview with links to individual dashboards. */

import { portfolioCoverage } from './portfolio-coverage.js'
import type { Portfolio } from '@commit-fit/domain'
import { paginate } from './pagination.js'
import { el } from './element.js'
import { rolePicker } from './personas.js'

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
  const views = rolePicker(roles)
  if (views.some((view) => view.hash === location.hash))
    roles.value = location.hash
  const rows = portfolio.repositories
  const filters = el(root, 'div', undefined, 'portfolio-filters')
  const owner = el(el(filters, 'label', 'Organization or owner'), 'select')
  owner.add(new Option('All owners', ''))
  const coverage = portfolioCoverage(root, portfolio)
  for (const value of coverage.owners) owner.add(new Option(value))
  const search = el(el(filters, 'label', 'Find a repository'), 'input')
  search.type = 'search'
  const sort = el(el(filters, 'label', 'Sort by'), 'select')
  for (const value of [
    'Flagged commits',
    'Latest activity',
    'Repository name',
    'Lines changed',
    'Flagged share',
  ])
    sort.add(new Option(value))
  const focus = el(el(filters, 'label', 'Health focus'), 'select')
  for (const item of [
    'All repositories',
    'Needs review',
    'Unknown checks',
    'Dependabot configured',
    'Older Dependabot keys',
    'Changed checks',
  ])
    focus.add(new Option(item))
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
  /**
   * Compute the flagged share with a safe denominator.
   * @param row - Repository summary.
   * @returns Fraction of scanned commits carrying findings.
   */
  const shareOf = (row: (typeof rows)[number]) =>
    row.flagged / Math.max(1, row.commits)
  /**
   * Refresh aggregate totals, coverage and visible repository cards.
   */
  function draw() {
    coverage.render(owner.value)
    const matches = rows.filter(
      (r) =>
        focusMatches(r, focus.selectedIndex) &&
        (!owner.value || owner.value === r.owner) &&
        (r.owner + '/' + r.name)
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
    )
    matches.sort((a, b) => {
      if (sort.selectedIndex === 1)
        return (b.last ?? '').localeCompare(a.last ?? '')
      if (sort.selectedIndex === 4) return shareOf(b) - shareOf(a)
      if (sort.selectedIndex === 2) return a.name.localeCompare(b.name)
      return sort.selectedIndex === 3
        ? b.lines - a.lines
        : b.flagged - a.flagged
    })
    totals.replaceChildren()
    for (const [label, value] of [
      ['Owners', new Set(matches.map((r) => r.owner)).size],
      ['Repositories', matches.length],
      ['Commits', matches.reduce((n, r) => n + r.commits, 0)],
      ['Flagged commits', matches.reduce((n, r) => n + r.flagged, 0)],
    ] as const) {
      const item = el(totals, 'div')
      el(item, 'dt', label)
      el(item, 'dd', value.toLocaleString())
    }
    status.textContent = matches.length
      ? String(matches.length) + ' matching repositories'
      : 'No matching repositories. Try a different owner or search.'
    paginate(controls, matches, 'repositories', { size: 12 }, (page) => {
      grid.replaceChildren()
      for (const row of page) {
        repositoryCard(row)
      }
    })
  }
  /**
   * Populate one card from the active page.
   * @param row - Repository summary.
   */
  function repositoryCard(row: Portfolio['repositories'][number]) {
    const card = el(grid, 'article')
    const title = el(card, 'h2')
    el(title, 'a', row.owner + '/' + row.name).href =
      'repositories/' + row.key + '/index.html' + roles.value
    el(
      card,
      'small',
      (row.last ? 'Last change ' + row.last.slice(0, 10) : 'Activity unknown') +
        ' · ' +
        row.head.slice(0, 9) +
        (row.limited ? ' · Limited scan' : ''),
    )
    const list = el(card, 'dl')
    if (row.branch) el(title, 'small', ' · ' + row.branch)
    for (const [name, value] of [
      ['Commits', row.commits],
      ['Flagged', row.flagged],
      ['Lines changed', row.lines],
      ['Contributors', row.contributors],
    ] as const) {
      const item = el(list, 'div')
      el(item, 'dt', name)
      el(item, 'dd', value.toLocaleString())
    }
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
    healthSummary(card, row)
  }
  for (const control of [owner, search, sort, focus, roles])
    control.oninput = draw
  draw()
}
/**
 * Apply one review focus without coupling selection to rendering.
 * @param row - Repository inventory row.
 * @param index - Selected focus option.
 * @returns Whether the repository belongs to this view.
 */
function focusMatches(row: Portfolio['repositories'][number], index: number) {
  const checks = row.checks ?? []
  switch (index) {
    case 1:
      return checks.some((c) => c.status === 'review')
    case 2:
      return checks.some((c) => c.status === 'unknown')
    case 3:
      return Boolean(row.automation?.dependabot.length)
    case 4:
      return checks.some(
        (c) => c.id === 'older-dependabot-keys' && c.status === 'review',
      )
    case 5:
      return Boolean(row.healthChange?.changes.length)
    default:
      return true
  }
}
/**
 * Link the repository health summary to its recorded checks and workflow inventory.
 * @param card - Repository container.
 * @param row - Repository metrics and optional prior comparison.
 */
function healthSummary(
  card: HTMLElement,
  row: Portfolio['repositories'][number],
) {
  if (row.grade) {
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
  if (row.checks) {
    const review = row.checks.filter((c) => c.status === 'review')
    const unknown = row.checks.filter((c) => c.status === 'unknown')
    const link = el(
      card,
      'a',
      'Health · ' +
        String(review.length) +
        ' for review · ' +
        String(unknown.length) +
        ' unknown',
      'portfolio-health',
    )
    link.href = 'repositories/' + row.key + '/index.html#health'
    if (row.healthChange)
      el(
        card,
        'small',
        String(row.healthChange.changes.length) +
          ' checks changed since ' +
          row.healthChange.previousScan.slice(0, 10),
      )
    link.setAttribute(
      'aria-label',
      link.textContent + ' for ' + row.owner + '/' + row.name,
    )
    if (row.automation)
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
}
