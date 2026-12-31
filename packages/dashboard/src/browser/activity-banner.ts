/** @file Render report-time repository activity with sampling and timestamp caveats. */

import { summarizeActivity, type Report } from '@commit-fit/domain'

type Activity = ReturnType<typeof summarizeActivity>

/**
 * Choose the singular or plural wording for a count.
 * @param count - Number of items described.
 * @param one - Wording for exactly one item.
 * @param many - Wording for any other count.
 * @returns The wording matching the count.
 */
function plural(count: number, one: string, many: string) {
  return count === 1 ? one : many
}

/**
 * Format the elapsed time at scan time in whole days.
 * @param days - Number of complete days since the latest change.
 * @returns Short duration suitable for a "last commit" label.
 */
function duration(days: number) {
  if (days === 0) return 'under a day'
  return plural(days, '1 day', String(days) + ' days')
}

/**
 * Compare the recent activity window with the one before it.
 * @param activity - Measured window length and commit counts.
 * @returns Sentence with both window counts.
 */
function windowCounts(activity: Activity) {
  const { windowDays, recent, previous } = activity
  const period = plural(windowDays, 'day', String(windowDays) + ' days')
  return `${String(recent)} ${plural(recent, 'commit', 'commits')} in the last ${period} · ${String(previous)} in the prior ${period}`
}

/**
 * Describe how long ago the latest commit landed and how busy the windows were.
 * @param age - Element receiving the recency label and date.
 * @param counts - Element receiving the window comparison.
 * @param activity - Measured recency and window counts.
 */
function showRecency(
  age: HTMLElement,
  counts: HTMLElement,
  activity: Activity,
) {
  const { daysSince, latestAt } = activity
  if (daysSince === null || !latestAt) {
    age.textContent = 'Last commit unknown'
    return
  }
  age.textContent = `Last commit ${duration(daysSince)} ago`
  const date = document.createElement('time')
  date.dateTime = latestAt
  date.textContent = latestAt.slice(0, 10) + ' UTC'
  age.append(' ', date)
  counts.textContent = windowCounts(activity)
}

/**
 * Mention timestamps left out of the activity windows.
 * @param excluded - Number of unusable commit dates.
 * @returns Caveat suffix, or nothing when every date was usable.
 */
function excludedNote(excluded: number) {
  if (!excluded) return ''
  return ` · ${String(excluded)} ${plural(excluded, 'date', 'dates')} excluded`
}

/**
 * Describe the scan coverage with its sampling and history caveats.
 * @param report - Report supplying the scan date.
 * @param activity - Measured sampling and exclusion details.
 * @param shallow - Whether any change lacks a parent diff.
 * @returns Scope sentence for the banner.
 */
function scopeText(report: Report, activity: Activity, shallow: boolean) {
  const scan = activity.limited ? 'Limited scan' : 'Scanned history'
  const note = shallow
    ? ' · Shallow history. Diff charts exclude changes with missing parents.'
    : ''
  return (
    scan +
    ' · ' +
    report.generated.slice(0, 10) +
    excludedNote(activity.excluded) +
    note
  )
}

/**
 * Summarize recency and adjacent activity windows.
 * @param container - Destination for the summary.
 * @param report - Report with optional activity measurements.
 */
export function showActivity(container: HTMLElement, report: Report) {
  const activity =
    report.activity ?? summarizeActivity(report.commits, report.generated)
  const age = document.createElement('b')
  const counts = document.createElement('span')
  const scope = document.createElement('span')
  container.classList.toggle('quiet', activity.recent === 0)
  showRecency(age, counts, activity)
  const shallow = report.commits.some((c) => c.diffUnavailable)
  scope.textContent = scopeText(report, activity, shallow)
  scope.hidden = ![activity.limited, activity.excluded, shallow].some(Boolean)
  container.replaceChildren(age, counts, scope)
}
