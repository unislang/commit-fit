/** @file Render report-time repository activity with sampling and timestamp caveats. */

import { summarizeActivity, type Report } from '@commit-fit/domain'

/**
 * Format the elapsed time at scan time in whole days.
 * @param days - Number of complete days since the latest change.
 * @returns Short duration suitable for a "last commit" label.
 */
function duration(days: number) {
  if (days === 0) return 'under a day'
  return days === 1 ? '1 day' : String(days) + ' days'
}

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
    age.textContent = `Last commit ${duration(daysSince)} ago`
    const date = document.createElement('time')
    date.dateTime = latestAt
    date.textContent = latestAt.slice(0, 10) + ' UTC'
    age.append(' ', date)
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
  const shallow = report.commits.some((c) => c.diffUnavailable)
  if (shallow)
    scope.textContent +=
      ' · Shallow history. Diff charts exclude changes with missing parents.'
  scope.hidden = !limited && !excluded && !shallow
  container.replaceChildren(age, counts, scope)
}
