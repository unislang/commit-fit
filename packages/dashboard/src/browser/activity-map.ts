/** @file Build the grouped monthly activity data behind the interactive explorer. */

import { locatedPaths } from '@commit-fit/reporting'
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
export type Selection = {
  label: string
  rows: Commit[]
  context?: string | undefined
}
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
type ChangedFile = Commit['files'][number]
const fileGroups = new Map<string, (file: ChangedFile) => string | undefined>([
  ['Folder', (file) => file.folder],
  ['File', (file) => file.path],
  ['Project', (file) => file.project ?? '.'],
  ['Language', (file) => file.language],
])

/**
 * Partition each change once so a drill-down retains only files from the selected group.
 * @param commit - Source revision or an already scoped selection.
 * @param group - Requested activity dimension.
 * @param groupsFor - Resolver for dimensions that apply to whole commits.
 * @param flagged - Restrict file groups to directly implicated paths.
 * @returns One selection per distinct label with scoped line counts and original revision IDs.
 * @throws For an unknown dimension.
 */
function selections(
  commit: Commit,
  group: string,
  groupsFor: ReturnType<typeof associations>,
  flagged: boolean,
): [string, Commit][] {
  const labelFor = fileGroups.get(group)
  if (!labelFor)
    return Array.from(new Set(groupsFor(commit, group)), (label) => [
      label,
      commit,
    ])
  const groups = new Map<string, ChangedFile[]>()
  const direct = flagged ? locatedPaths(commit) : null
  for (const file of commit.files) {
    if (direct && !direct.has(file.path)) continue
    const label = labelFor(file)
    if (!label) continue
    const subset = groups.get(label) ?? []
    subset.push(file)
    groups.set(label, subset)
  }
  return Array.from(groups, ([label, files]) => [
    label,
    files.length === commit.files.length
      ? commit
      : {
          ...commit,
          files,
          added: files.reduce((total, file) => total + file.added, 0),
          deleted: files.reduce((total, file) => total + file.deleted, 0),
        },
  ])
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
  /**
   * Compute the selected measure for a subset.
   * @param items - Already filtered commits.
   * @returns Line volume or commit count.
   */
  const value = (items: Commit[]) =>
    measure === 'Lines changed'
      ? items.reduce((sum, c) => sum + c.added + c.deleted, 0)
      : items.length
  for (const c of rows) {
    if (measure === 'Flagged commits' && !c.findings.length) continue
    if (
      measure === 'Corrective commits' &&
      !['fix', 'defect', 'regression', 'revert'].includes(c.type)
    )
      continue
    for (const [label, scoped] of selections(
      c,
      group,
      groupsFor,
      measure === 'Flagged commits',
    )) {
      months.add(c.date.slice(0, 7))
      const list = labels.get(label) ?? []
      list.push(scoped)
      labels.set(label, list)
    }
  }
  const ranked = [...labels]
    .map(([label, items]) => ({ label, rows: items, total: value(items) }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))
  return { ranked, months: [...months].sort(), value }
}
