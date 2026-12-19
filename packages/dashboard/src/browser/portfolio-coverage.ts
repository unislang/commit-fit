/** @file Expose portfolio omissions, failures and previous successful reports. */

import type { Portfolio } from '@commit-fit/domain'
import { pages } from './pagination.js'
import { el } from './element.js'

const stages = {
  identity: 'Check repository identity and refresh the discovery inventory.',
  metadata: 'Check access to the requested GitHub metadata and retry.',
  clone: 'Check Git credentials, branch and repository access.',
  analysis: 'Check the local repository, review settings and output directory.',
}
/**
 * Collect coverage information across repository outcomes.
 * @param root - Portfolio dashboard.
 * @param portfolio - Portfolio data and discovery gaps.
 * @returns Available owners and a coverage renderer.
 */
export function portfolioCoverage(root: HTMLElement, portfolio: Portfolio) {
  const failures = portfolio.failures ?? []
  const gaps = portfolio.gaps ?? []
  const skipped = portfolio.skipped ?? []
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
    const stale = missing.filter((item) => item.previous).length
    const checks = current.flatMap((r) => r.checks ?? [])
    const known = checks.filter((c) => c.status !== 'unknown').length
    const summary = el(panel, 'div', undefined, 'row')
    el(summary, 'b', 'Scan coverage · ' + (owner || 'All owners'))
    el(
      summary,
      'span',
      String(current.length) +
        ' current · ' +
        String(stale) +
        ' stale · ' +
        String(missing.length - stale) +
        ' unavailable · ' +
        String(excluded.length) +
        ' skipped',
    )
    el(
      panel,
      'small',
      String(known) +
        ' of ' +
        String(checks.length) +
        ' current checks have measurements. Stale reports are excluded from totals.',
    )
    if (portfolio.inventoryDate)
      el(panel, 'small', 'Inventory · ' + portfolio.inventoryDate)
    pages(
      panel,
      gaps.filter((g) => !owner || owner === g),
      'organizations',
      (node, gap) => {
        el(
          node,
          'p',
          'Inventory unavailable for ' + gap + '. Verify organization access.',
          'warn',
        )
      },
    )
    if (!missing.length && !excluded.length) return
    const details = el(panel, 'details')
    el(details, 'summary', 'Review coverage gaps')
    pages(details, missing, 'unavailable scans', (node, item) => {
      const row = el(node, 'div', undefined, 'row')
      el(row, 'b', item.owner + '/' + item.name)
      el(row, 'span', stages[item.stage])
      if (item.previous) {
        const link = el(
          row,
          'a',
          'Last successful scan · ' + item.previous.generated.slice(0, 10),
        )
        link.href = 'repositories/' + item.previous.key + '/index.html#health'
      }
    })
    pages(details, excluded, 'skipped scans', (node, item) => {
      el(node, 'p', item.owner + '/' + item.name + ' · ' + item.reason)
    })
  }
  return { owners, render }
}
