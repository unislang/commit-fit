/** @file Build the grouped monthly activity data behind the interactive explorer. */

import { locatedPaths } from '@commit-fit/reporting'
import {
  keys,
  type Report,
  type Commit,
  type ChangedFile,
} from '@commit-fit/domain'

export enum Group {
  Folder = 'Folder',
  /** Offered through `groups` and resolved by name. @public */
  Feature = 'Feature',
  Project = 'Project',
  Language = 'Language',
  Author = 'Author',
  File = 'File',
  /** Offered through `groups` and resolved by name. @public */
  Tag = 'Tag',
  /** Offered through `groups` and resolved by name. @public */
  Type = 'Type',
  Finding = 'Finding',
  Evidence = 'Evidence',
  Task = 'Replay task',
}
export enum Measure {
  Commits = 'Commits',
  Flagged = 'Flagged commits',
  Corrective = 'Corrective commits',
  Lines = 'Lines changed',
}
export const groups = Object.values(Group)
export const measures = Object.values(Measure)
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
  const resolvers = linkedGroups(report)
  /**
   * Resolve a commit’s labels for an explorer dimension.
   * @param c - Selected commit.
   * @param group - Requested grouping.
   * @returns Applicable labels for the current report.
   * @throws If the dimension is unsupported.
   */
  const groupsFor = (c: Commit, group: string) => {
    const resolve = resolvers.get(group)
    return resolve ? resolve(c) : keys(c, group)
  }
  return groupsFor
}
/**
 * Add a value to the list kept under a key, creating the list on first use.
 * @param index - Lists by key.
 * @param key - Key owning the value.
 * @param value - Value to append.
 */
function append<Value>(index: Map<string, Value[]>, key: string, value: Value) {
  const list = index.get(key) ?? []
  list.push(value)
  index.set(key, list)
}
/**
 * Index the kinds of evidence recorded against each commit.
 * @param report - Repository report with optional evidence.
 * @returns Evidence kinds by commit ID.
 */
function evidenceKinds(report: Report) {
  const events = new Map<string, string[]>()
  for (const e of report.evidence ?? []) append(events, e.commit, e.kind)
  return events
}
/**
 * Index the replay tasks that exercised each commit.
 * @param report - Repository report with optional experiments.
 * @returns Task labels by commit ID.
 */
function replayTasks(report: Report) {
  const tasks = new Map<string, string[]>()
  const runs = report.experiments ?? []
  const links = runs.flatMap((run) =>
    run.results.flatMap((task) =>
      task.commits.map((id) => [id, run.pr + ' / ' + task.id] as const),
    ),
  )
  for (const [id, label] of links) append(tasks, id, label)
  return tasks
}
/**
 * Build the label resolvers for dimensions outside the standard commit keys.
 * @param report - Repository report containing linked records.
 * @returns Resolvers by dimension name.
 */
function linkedGroups(report: Report) {
  const events = evidenceKinds(report)
  const tasks = replayTasks(report)
  return new Map<string, (c: Commit) => string[]>([
    [Group.Finding, (c) => c.findings.map((f) => f.rule)],
    [Group.Evidence, (c) => events.get(c.id) ?? []],
    [Group.Task, (c) => tasks.get(c.id) ?? []],
    [Group.Author, (c) => [c.name + ' · ' + c.author]],
  ])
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
const fileGroups = new Map<string, (file: ChangedFile) => string | undefined>([
  [Group.Folder, (file) => file.folder],
  [Group.File, (file) => file.path],
  [Group.Project, (file) => file.project ?? '.'],
  [Group.Language, (file) => file.language],
])

/**
 * Keep every file, or only the directly implicated ones for flagged activity.
 * @param commit - Source revision.
 * @param flagged - Restrict to paths located by a finding.
 * @returns Files eligible for grouping.
 */
function eligibleFiles(commit: Commit, flagged: boolean) {
  if (!flagged) return commit.files
  const direct = locatedPaths(commit)
  return commit.files.filter((file) => direct.has(file.path))
}

/**
 * Group files by a label, skipping files without one.
 * @param files - Files eligible for grouping.
 * @param labelFor - Reader of the group label for a file.
 * @returns Files by distinct label.
 */
function filesByLabel(
  files: readonly ChangedFile[],
  labelFor: (file: ChangedFile) => string | undefined,
) {
  const groups = new Map<string, ChangedFile[]>()
  for (const file of files) {
    const label = labelFor(file)
    if (label) append(groups, label, file)
  }
  return groups
}

/**
 * Narrow a commit to a subset of its files with matching line counts.
 * @param commit - Source revision.
 * @param files - Files belonging to one group.
 * @returns The same commit when nothing was removed, otherwise a scoped copy.
 */
function scopedCommit(commit: Commit, files: ChangedFile[]): Commit {
  if (files.length === commit.files.length) return commit
  return {
    ...commit,
    files,
    added: files.reduce((total, file) => total + file.added, 0),
    deleted: files.reduce((total, file) => total + file.deleted, 0),
  }
}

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
  const groups = filesByLabel(eligibleFiles(commit, flagged), labelFor)
  return Array.from(groups, ([label, files]) => [
    label,
    scopedCommit(commit, files),
  ])
}

const corrective = ['fix', 'defect', 'regression', 'revert']
const measureFilters = new Map<string, (c: Commit) => boolean>([
  [Measure.Flagged, (c) => c.findings.length > 0],
  [Measure.Corrective, (c) => corrective.includes(c.type)],
])

/**
 * Keep only the commits counted by a measure.
 * @param rows - Visible commits.
 * @param measure - Activity measure.
 * @returns Flagged or corrective commits for those measures, otherwise every commit.
 */
function measured(rows: Commit[], measure: string) {
  const keep = measureFilters.get(measure)
  return keep ? rows.filter(keep) : rows
}

/**
 * Sum the selected unit across a group.
 * @param items - Group members.
 * @param measure - Selected measurement.
 * @returns Line count or commit count.
 */
function volume(items: Commit[], measure: string) {
  return Object.is(measure, Measure.Lines)
    ? items.reduce((total, c) => total + c.added + c.deleted, 0)
    : items.length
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
  const value = (items: Commit[]) => volume(items, measure)
  const flagged = Object.is(measure, Measure.Flagged)
  for (const c of measured(rows, measure))
    for (const [label, scoped] of selections(c, group, groupsFor, flagged)) {
      months.add(c.date.slice(0, 7))
      append(labels, label, scoped)
    }
  const ranked = [...labels]
    .map(([label, items]) => ({ label, rows: items, total: value(items) }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))
  return { ranked, months: [...months].sort(), value }
}
