/** @file Project commit selections and repository reports into privacy-limited dashboard summaries. */

import { repositoryGrade } from './grade.js'
import { locatedPaths } from './file-scope.js'
import type {
  Commit,
  GithubRepository,
  Report,
  PortfolioRepository,
} from '@commit-fit/domain'

/** Commits and flagged commits counted for one month or group. */
export type GroupCounts = { total: number; flags: number }

/**
 * Add one change to a summary bucket.
 * @param target - Monthly or dimension accumulator.
 * @param label - Bucket key.
 * @param flags - One for a flagged change and zero otherwise.
 */
function count(target: Map<string, GroupCounts>, label: string, flags: number) {
  const prior = target.get(label) ?? { total: 0, flags: 0 }
  target.set(label, { total: prior.total + 1, flags: prior.flags + flags })
}

type Labels = (commit: Commit) => readonly string[]
type Scope = { labels: Labels; byPath: boolean }

/**
 * Choose the labels that carry a commit's evidence: affected files only, or every label.
 * @param commit - Measured revision.
 * @param all - Every label the commit projects onto.
 * @param scope - Grouping projection and whether evidence is attributed by path.
 * @returns Labels counted as flagged when the commit has findings.
 */
function directLabels(commit: Commit, all: Set<string>, scope: Scope) {
  return scope.byPath ? affectedLabels(commit, scope.labels) : all
}

/**
 * Count a commit once per label of the active grouping dimension.
 * @param groups - Dimension accumulator.
 * @param commit - Measured revision.
 * @param flags - One for a flagged change and zero otherwise.
 * @param scope - Grouping projection and whether evidence is attributed by path.
 */
function countGroups(
  groups: Map<string, GroupCounts>,
  commit: Commit,
  flags: number,
  scope: Scope,
) {
  const all = new Set(scope.labels(commit))
  const direct = directLabels(commit, all, scope)
  for (const name of all) count(groups, name, direct.has(name) ? flags : 0)
}

/**
 * Compute summary counters, monthly activity and hotspot groups without changing source order.
 * @param rows - Commits remaining after all filters.
 * @param labels - Function projecting a commit onto the active grouping dimension.
 * @param byPath - Count direct evidence for file-derived dimensions only.
 * @returns Selection totals and independent group counts with each commit counted once per label.
 */
export function selectionSummary(
  rows: readonly Commit[],
  labels: Labels,
  byPath = false,
) {
  const months = new Map<string, GroupCounts>(),
    groups = new Map<string, GroupCounts>()
  const authors = new Set<string>(),
    files = new Set<string>()
  let added = 0,
    deleted = 0,
    flagged = 0
  const scope: Scope = { labels, byPath }
  for (const commit of rows) {
    authors.add(commit.author)
    commit.files.forEach((file) => files.add(file.path))
    added += commit.added
    deleted += commit.deleted
    const flags = Number(commit.findings.length > 0)
    flagged += flags
    count(months, commit.date.slice(0, 7), flags)
    countGroups(groups, commit, flags, scope)
  }
  return { authors, files: files.size, added, deleted, flagged, months, groups }
}

/**
 * Reuse the grouping function on just the files named in findings.
 * @param commit - Original measured revision.
 * @param labels - File-based dimension projection.
 * @returns Distinct affected labels.
 */
function affectedLabels(commit: Commit, labels: Labels) {
  const paths = locatedPaths(commit)
  return new Set(
    labels({ ...commit, files: commit.files.filter((f) => paths.has(f.path)) }),
  )
}

/**
 * Read the verified GitHub identity of a repository when one was supplied.
 * @param entry - Optional verified GitHub identity.
 * @returns Repository identifier and branch, both absent without an identity.
 */
function identity(entry: GithubRepository | undefined) {
  return { repositoryId: entry?.id, branch: entry?.branch }
}

/**
 * Keep only the publishable automation counts of a report.
 * @param report - Completed repository report.
 * @returns Workflow and Dependabot evidence, absent when it was not collected.
 */
function automation(report: Report) {
  return (
    report.automation && {
      workflows: report.automation.workflows,
      dependabot: report.automation.dependabot,
    }
  )
}

/**
 * Reduce health checks to their identity and outcome.
 * @param report - Completed repository report.
 * @returns Compact checks, absent when health was not assessed.
 */
function checks(report: Report) {
  return report.health?.map(({ id, title, status, severity }) => ({
    id,
    title,
    status,
    severity,
  }))
}

/**
 * Summarize the size of the scanned history.
 * @param report - Completed repository report.
 * @returns Revision, contributor, flagged and changed-line totals.
 */
function totals(report: Report) {
  return {
    commits: report.commits.length,
    contributors: report.profiles.length,
    flagged: report.commits.filter((c) => c.findings.length).length,
    lines: report.commits.reduce((sum, c) => sum + c.added + c.deleted, 0),
  }
}

/**
 * Select aggregate fields suitable for an organization index, omitting personal data and secret metadata.
 * @param report - Completed repository report.
 * @param label - Owner and repository display names.
 * @param key - Opaque identifier of the published directory.
 * @param entry - Optional verified GitHub identity.
 * @returns A compact portfolio member with links to its detailed report.
 */
export function portfolioEntry(
  report: Report,
  label: { owner: string; name: string },
  key: string,
  entry?: GithubRepository,
): PortfolioRepository {
  const { current, policy } = repositoryGrade(report)
  const activity = report.activity ?? { latestAt: null, limited: false }
  return {
    grade: {
      letter: current.grade,
      confidence: current.confidence,
      windowDays: policy.windowDays,
      version: policy.version,
    },
    ...label,
    key,
    ...identity(entry),
    automation: automation(report),
    checks: checks(report),
    healthChange: report.healthChange,
    dependencies: report.sbom?.packages.length,
    head: report.head,
    ...totals(report),
    last: activity.latestAt,
    limited: activity.limited,
  }
}
