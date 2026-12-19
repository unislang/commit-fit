/** @file Project a revision onto matching files while retaining its Git identity and ancestry. */
import type { Commit, Finding } from '@commit-fit/domain'

/** Restrict file metrics by project root and language. Empty values leave that dimension open. */
export interface FileScope {
  readonly project: string
  readonly language: string
}

/**
 * Restrict path metrics and located findings to files matching every active dimension.
 * Preserve whole-commit evidence and avoid reading deferred diff ranges.
 * @param commit - Source revision, including any baseline observations.
 * @param scope - File constraints. Empty strings leave a dimension unrestricted.
 * @returns An immutable projection, with zero files when no path matches.
 */
export function scopeCommit(commit: Commit, scope: FileScope): Commit {
  const { project, language } = scope
  if (!project && !language) return commit
  const files = commit.files.filter(
    (f) =>
      (!project || (f.project ?? '.') === project) &&
      (!language || f.language === language),
  )
  if (files.length === commit.files.length) return commit
  const paths = new Set(files.map((f) => f.path))
  /**
   * Retain unlocated evidence and findings about selected files.
   * @param finding - Review observation.
   * @returns Whether the observation belongs in the projected revision.
   */
  const visible = (finding: Finding) =>
    !finding.location || paths.has(finding.location.path)
  let added = 0,
    deleted = 0,
    before = 0,
    after = 0,
    measured = 0
  for (const file of files) {
    added += file.added
    deleted += file.deleted
    if (file.complexity) {
      before += file.complexity.before
      after += file.complexity.after
      measured++
    }
  }
  return {
    ...commit,
    files,
    added,
    deleted,
    complexity: measured
      ? { before, after, delta: after - before, measured }
      : undefined,
    findings: commit.findings.filter(visible),
    baseline: commit.baseline
      ? { findings: commit.baseline.findings.filter(visible) }
      : undefined,
  }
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
