/** @file Build the grouped monthly activity data behind the interactive explorer. */

import { keys, type Report, type Commit } from '@commit-fit/domain'

export const groups = [
  'Folder',
  'Feature',
  'Project',
  'Language',
  'Author',
  'File',
  'Tag',
  'Type',
  'Finding',
  'Evidence',
  'Replay task',
]
export const measures = [
  'Commits',
  'Flagged commits',
  'Corrective commits',
  'Lines changed',
]
export type Selection = { label: string; rows: Commit[] }
/**
 * Index evidence and replay tasks alongside standard commit dimensions.
 * @param report - Repository report containing linked records.
 * @returns A lookup from commit and dimension to group labels.
 */
export function associations(report: Report) {
  const events = new Map<string, string[]>()
  const tasks = new Map<string, string[]>()
  for (const e of report.evidence ?? [])
    events.set(e.commit, [...(events.get(e.commit) ?? []), e.kind])
  for (const run of report.experiments ?? [])
    for (const task of run.results)
      for (const id of task.commits)
        tasks.set(id, [...(tasks.get(id) ?? []), run.pr + ' / ' + task.id])
  /**
   * Resolve a commit’s labels for an explorer dimension.
   * @param c - Selected commit.
   * @param group - Requested grouping.
   * @returns Applicable labels for the current report.
   * @throws If the dimension is unsupported.
   */
  const groupsFor = (c: Commit, group: string) => {
    if (group === 'Finding') return c.findings.map((f) => f.rule)
    if (group === 'Evidence') return events.get(c.id) ?? []
    if (group === 'Replay task') return tasks.get(c.id) ?? []
    if (group === 'Author') return [c.name + ' · ' + c.author]
    return keys(c, group)
  }
  return groupsFor
}
/**
 * Summarize one activity selection.
 * @param rows - Selected commits.
 * @returns Commit, flagged, changed line and contributor counts in that order.
 */
export function totals(rows: Commit[]) {
  return [
    rows.length,
    rows.filter((c) => c.findings.length).length,
    rows.reduce((n, c) => n + c.added + c.deleted, 0),
    new Set(rows.map((c) => c.author)).size,
  ]
}
/**
 * Filter by measure and rank deduplicated groups for the heatmap.
 * @param rows - Visible commits.
 * @param group - Grouping dimension.
 * @param measure - Activity measure.
 * @param groupsFor - Group resolver for this report.
 * @returns Ranked rows, ordered month keys and the aggregation function.
 */
export function activityMap(
  rows: Commit[],
  group: string,
  measure: string,
  groupsFor: ReturnType<typeof associations>,
) {
  const labels = new Map<string, Commit[]>()
  const months = new Set<string>()
  const accepted = rows.filter((c) => {
    if (measure === 'Flagged commits') return c.findings.length > 0
    if (measure === 'Corrective commits')
      return ['fix', 'defect', 'regression', 'revert'].includes(c.type)
    return true
  })
  /**
   * Compute the selected measure for a subset.
   * @param items - Already filtered commits.
   * @returns Line volume or commit count.
   */
  const value = (items: Commit[]) =>
    measure === 'Lines changed'
      ? items.reduce((sum, c) => sum + c.added + c.deleted, 0)
      : items.length
  for (const c of accepted) {
    months.add(c.date.slice(0, 7))
    for (const label of new Set(groupsFor(c, group))) {
      const list = labels.get(label) ?? []
      list.push(c)
      labels.set(label, list)
    }
  }
  const ranked = [...labels]
    .map(([label, items]) => ({ label, rows: items, total: value(items) }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))
  return { ranked, months: [...months].sort(), value }
}
