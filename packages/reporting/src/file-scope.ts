/** @file Project a revision onto matching files while retaining its Git identity and ancestry. */
import type { ChangedFile, Commit, Finding } from '@commit-fit/domain'

/** Restrict file metrics by project root and language. Empty values leave that dimension open. */
export interface FileScope {
  readonly project: string
  readonly language: string
}

/**
 * Compare one file attribute with a constraint that may be left open.
 * @param wanted - Required value. An empty string accepts anything.
 * @param actual - Attribute of the file.
 * @returns Whether the dimension is unrestricted or matches exactly.
 */
function within(wanted: string, actual: string | undefined) {
  return !wanted || actual === wanted
}

/**
 * Check a file against every active dimension.
 * @param file - Changed file, attributed to the root project when unassigned.
 * @param scope - File constraints.
 * @returns Whether the file belongs in the projection.
 */
function matches(file: ChangedFile, scope: FileScope) {
  return (
    within(scope.project, file.project ?? '.') &&
    within(scope.language, file.language)
  )
}

/**
 * Add a list of numbers.
 * @param values - Numbers to add.
 * @returns Their total, or zero for an empty list.
 */
function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0)
}

/**
 * Total cyclomatic complexity over the files that were measured.
 * @param files - Selected files.
 * @returns Totals with the measured file count, or undefined when nothing was measured.
 */
function complexity(files: ChangedFile[]) {
  const measured = files.flatMap((file) => file.complexity ?? [])
  if (!measured.length) return undefined
  const before = sum(measured.map((m) => m.before))
  const after = sum(measured.map((m) => m.after))
  return { before, after, delta: after - before, measured: measured.length }
}

/**
 * Rebuild a revision around a subset of its files.
 * @param commit - Source revision, including any baseline observations.
 * @param files - Files that matched the scope.
 * @returns A copy with recomputed totals and only unlocated or selected findings.
 */
function project(commit: Commit, files: ChangedFile[]): Commit {
  const paths = new Set(files.map((f) => f.path))
  /**
   * Retain unlocated evidence and findings about selected files.
   * @param finding - Review observation.
   * @returns Whether the observation belongs in the projected revision.
   */
  const visible = (finding: Finding) =>
    !finding.location || paths.has(finding.location.path)
  return {
    ...commit,
    files,
    added: sum(files.map((f) => f.added)),
    deleted: sum(files.map((f) => f.deleted)),
    complexity: complexity(files),
    findings: commit.findings.filter(visible),
    baseline: commit.baseline
      ? { findings: commit.baseline.findings.filter(visible) }
      : undefined,
  }
}

/**
 * Restrict path metrics and located findings to files matching every active dimension.
 * Preserve whole-commit evidence and avoid reading deferred diff ranges.
 * @param commit - Source revision, including any baseline observations.
 * @param scope - File constraints. Empty strings leave a dimension unrestricted.
 * @returns An immutable projection, with zero files when no path matches.
 */
export function scopeCommit(commit: Commit, scope: FileScope): Commit {
  const files = commit.files.filter((f) => matches(f, scope))
  if (files.length === commit.files.length) return commit
  return project(commit, files)
}
/**
 * Collect each path named by a finding once, regardless of how many rules it triggered.
 * @param commit - Revision with normal review evidence.
 * @returns Paths carrying direct evidence. Whole-commit findings have no file attribution.
 */
export function locatedPaths(commit: Commit) {
  return new Set(
    commit.findings.flatMap((f) => (f.location ? [f.location.path] : [])),
  )
}
