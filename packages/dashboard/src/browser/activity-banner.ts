/** @file Render report-time repository activity with sampling and timestamp caveats. */

import { summarizeActivity, type Report } from '@commit-fit/domain'

/**
 * Summarize recency and adjacent activity windows.
 * @param container - Destination for the summary.
 * @param report - Report with optional activity measurements.
 */
export function showActivity(container: HTMLElement, report: Report) {
  const activity =
    report.activity ?? summarizeActivity(report.commits, report.generated)
  const {
    daysSince,
    latestAt,
    windowDays,
    recent,
    previous,
    limited,
    excluded,
  } = activity
  const age = document.createElement('b')
  const counts = document.createElement('span')
  const scope = document.createElement('span')
  container.classList.toggle('quiet', recent === 0)
  if (daysSince === null || !latestAt) {
    age.textContent = 'Last commit unknown'
  } else {
    const elapsed =
      daysSince === 0
        ? 'under a day'
        : daysSince === 1
          ? '1 day'
          : String(daysSince) + ' days'
    age.textContent = `Last commit ${elapsed} ago · ${latestAt.slice(0, 10)} UTC`
    const period = windowDays === 1 ? 'day' : String(windowDays) + ' days'
    counts.textContent = `${String(recent)} ${recent === 1 ? 'commit' : 'commits'} in the last ${period} · ${String(previous)} in the prior ${period}`
  }
  scope.textContent =
    (limited ? 'Limited scan' : 'Scanned history') +
    ' · ' +
    report.generated.slice(0, 10) +
    (excluded
      ? ` · ${String(excluded)} ${excluded === 1 ? 'date' : 'dates'} excluded`
      : '')
  container.replaceChildren(age, counts, scope)
}
