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
  const prior = target.get(label)
  target.set(label, {
    total: (prior?.total ?? 0) + 1,
    flags: (prior?.flags ?? 0) + flags,
  })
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
  labels: (commit: Commit) => readonly string[],
  byPath = false,
) {
  const months = new Map<string, GroupCounts>(),
    groups = new Map<string, GroupCounts>()
  const authors = new Set<string>(),
    files = new Set<string>()
  let added = 0,
    deleted = 0,
    flagged = 0
  for (const commit of rows) {
    authors.add(commit.author)
    for (const file of commit.files) files.add(file.path)
    added += commit.added
    deleted += commit.deleted
    const flags = Number(commit.findings.length > 0)
    flagged += flags
    count(months, commit.date.slice(0, 7), flags)
    const all = new Set(labels(commit))
    const direct = byPath ? affectedLabels(commit, labels) : all
    for (const name of all) count(groups, name, direct.has(name) ? flags : 0)
  }
  return { authors, files: files.size, added, deleted, flagged, months, groups }
}

/**
 * Reuse the grouping function on just the files named in findings.
 * @param commit - Original measured revision.
 * @param labels - File-based dimension projection.
 * @returns Distinct affected labels.
 */
function affectedLabels(
  commit: Commit,
  labels: (commit: Commit) => readonly string[],
) {
  const paths = locatedPaths(commit)
  return new Set(
    labels({ ...commit, files: commit.files.filter((f) => paths.has(f.path)) }),
  )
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
  return {
    grade: {
      letter: current.grade,
      confidence: current.confidence,
      windowDays: policy.windowDays,
      version: policy.version,
    },
    ...label,
    key,
    repositoryId: entry?.id,
    branch: entry?.branch,
    automation: report.automation && {
      workflows: report.automation.workflows,
      dependabot: report.automation.dependabot,
    },
    checks: report.health?.map(({ id, title, status, severity }) => ({
      id,
      title,
      status,
      severity,
    })),
    healthChange: report.healthChange,
    dependencies: report.sbom?.packages.length,
    head: report.head,
    commits: report.commits.length,
    contributors: report.profiles.length,
    flagged: report.commits.filter((c) => c.findings.length).length,
    lines: report.commits.reduce((sum, c) => sum + c.added + c.deleted, 0),
    last: report.activity?.latestAt ?? null,
    limited: report.activity?.limited ?? false,
  }
}
