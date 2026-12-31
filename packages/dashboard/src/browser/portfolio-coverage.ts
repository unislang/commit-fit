/** @file Expose portfolio omissions, failures and previous successful reports. */

import type {
  Portfolio,
  PortfolioIssue,
  PortfolioRepository,
  SkippedRepository,
} from '@commit-fit/domain'
import { pages } from './pagination.js'
import { el } from './element.js'

const stages = {
  identity: 'Check repository identity and refresh the discovery inventory.',
  metadata: 'Check access to the requested GitHub metadata and retry.',
  clone: 'Check Git credentials, branch and repository access.',
  analysis: 'Check the local repository, review settings and output directory.',
}

/**
 * Treat an absent optional collection as empty.
 * @param items - Recorded entries, if any.
 * @returns The entries or an empty list.
 */
function listed<T>(items: T[] | undefined) {
  return items ?? []
}

/**
 * Count scans by outcome and the checks that carry measurements.
 * @param panel - Coverage region.
 * @param title - Heading naming the selected owner.
 * @param current - Repositories with a current report.
 * @param missing - Failed scans in the selected view.
 * @param skipped - Number of deliberately excluded repositories.
 */
function tally(
  panel: HTMLElement,
  title: string,
  current: PortfolioRepository[],
  missing: PortfolioIssue[],
  skipped: number,
) {
  const stale = missing.filter((item) => item.previous).length
  const checks = current.flatMap((r) => listed(r.checks))
  const known = checks.filter((c) => c.status !== 'unknown').length
  const summary = el(panel, 'div', undefined, 'row')
  el(summary, 'b', title)
  const counts = [
    String(current.length) + ' current',
    String(stale) + ' stale',
    String(missing.length - stale) + ' unavailable',
    String(skipped) + ' skipped',
  ]
  el(summary, 'span', counts.join(' · '))
  el(
    panel,
    'small',
    String(known) +
      ' of ' +
      String(checks.length) +
      ' current checks have measurements. Stale reports are excluded from totals.',
  )
}

/**
 * Warn about organizations whose inventory could not be read.
 * @param panel - Coverage region.
 * @param gaps - Organizations without an inventory.
 */
function inventoryGaps(panel: HTMLElement, gaps: string[]) {
  pages(panel, gaps, 'organizations', (node, gap) => {
    el(
      node,
      'p',
      'Inventory unavailable for ' + gap + '. Verify organization access.',
      'warn',
    )
  })
}

/**
 * Explain one failed scan and link its last successful report.
 * @param node - Current page of failures.
 * @param item - Failed scan.
 */
function unavailable(node: HTMLElement, item: PortfolioIssue) {
  const row = el(node, 'div', undefined, 'row')
  el(row, 'b', item.owner + '/' + item.name)
  el(row, 'span', stages[item.stage])
  if (!item.previous) return
  const link = el(
    row,
    'a',
    'Last successful scan · ' + item.previous.generated.slice(0, 10),
  )
  link.href = 'repositories/' + item.previous.key + '/index.html#health'
}

/**
 * Keep failed and skipped scans reviewable behind one disclosure.
 * @param panel - Coverage region.
 * @param missing - Failed scans in the selected view.
 * @param excluded - Deliberately skipped repositories in the selected view.
 */
function coverageGaps(
  panel: HTMLElement,
  missing: PortfolioIssue[],
  excluded: SkippedRepository[],
) {
  if (!missing.length && !excluded.length) return
  const details = el(panel, 'details')
  el(details, 'summary', 'Review coverage gaps')
  pages(details, missing, 'unavailable scans', unavailable)
  pages(details, excluded, 'skipped scans', (node, item) => {
    el(node, 'p', item.owner + '/' + item.name + ' · ' + item.reason)
  })
}

/**
 * Collect coverage information across repository outcomes.
 * @param root - Portfolio dashboard.
 * @param portfolio - Portfolio data and discovery gaps.
 * @returns Available owners and a coverage renderer.
 */
export function portfolioCoverage(root: HTMLElement, portfolio: Portfolio) {
  const failures = listed(portfolio.failures)
  const gaps = listed(portfolio.gaps)
  const skipped = listed(portfolio.skipped)
  const all = [...portfolio.repositories, ...failures, ...skipped]
  const panel = el(root, 'section', undefined, 'scan-coverage')
  panel.setAttribute('aria-label', 'Scan coverage')
  const owners = [
    ...new Set([...all.map((item) => item.owner), ...gaps]),
  ].sort()
  /**
   * Show coverage for the current owner selection.
   * @param owner - Owner filter or empty for all.
   */
  function render(owner: string) {
    panel.replaceChildren()
    /**
     * Apply the current organization filter.
     * @param item - Portfolio member or issue.
     * @returns Whether this entry belongs in the selected view.
     */
    const match = (item: { owner: string }) => !owner || owner === item.owner
    const current = portfolio.repositories.filter(match)
    const missing = failures.filter(match)
    const excluded = skipped.filter(match)
    tally(panel, heading(owner), current, missing, excluded.length)
    if (portfolio.inventoryDate)
      el(panel, 'small', 'Inventory · ' + portfolio.inventoryDate)
    inventoryGaps(
      panel,
      gaps.filter((gap) => match({ owner: gap })),
    )
    coverageGaps(panel, missing, excluded)
  }
  return { owners, render }
}

/**
 * Title the coverage summary with the selected owner.
 * @param owner - Owner filter or empty for all.
 * @returns Heading text for the summary row.
 */
function heading(owner: string) {
  return 'Scan coverage · ' + (owner || 'All owners')
}
