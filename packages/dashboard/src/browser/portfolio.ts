/** @file Render a sortable multi-repository overview with links to individual dashboards. */

import { portfolioCoverage } from './portfolio-coverage.js'
import type { Portfolio } from '@commit-fit/domain'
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
  const grid = el(root, 'div', undefined, 'plots portfolio-list')
  const more = el(root, 'button', 'Show more repositories')
  const size = 12
  let limit = size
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
        (!focus.selectedIndex ||
          (focus.selectedIndex === 1 &&
            r.checks?.some((c) => c.status === 'review')) ||
          (focus.selectedIndex === 2 &&
            r.checks?.some((c) => c.status === 'unknown')) ||
          (focus.selectedIndex === 3 && r.automation?.dependabot.length) ||
          (focus.selectedIndex === 4 &&
            r.checks?.some(
              (c) => c.id === 'older-dependabot-keys' && c.status === 'review',
            )) ||
          (focus.selectedIndex === 5 && r.healthChange?.changes.length)) &&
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
    more.hidden = matches.length <= limit
    status.textContent = matches.length
      ? 'Showing ' +
        String(Math.min(limit, matches.length)) +
        ' of ' +
        String(matches.length) +
        ' matching repositories'
      : 'No matching repositories. Try a different owner or search.'
    grid.replaceChildren()
    for (const row of matches.slice(0, limit)) {
      const card = el(grid, 'article')
      const title = el(card, 'h2')
      el(title, 'a', row.owner + '/' + row.name).href =
        'repositories/' + row.key + '/index.html' + roles.value
      el(
        card,
        'small',
        (row.last
          ? 'Last change ' + row.last.slice(0, 10)
          : 'Activity unknown') +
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
  }
  more.onclick = () => {
    const start = limit
    limit += size
    draw()
    grid.querySelectorAll<HTMLAnchorElement>('h2 a')[start]?.focus()
  }
  for (const control of [owner, search, sort, focus])
    control.oninput = () => {
      limit = size
      draw()
    }
  roles.oninput = draw
  draw()
}
