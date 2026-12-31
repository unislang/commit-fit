/** @file Convert raw Git patches and optional model reviews into normalized commit records. */

import {
  type Commit,
  type Patch,
  type ChangedFile,
  type Finding,
  type CommitLink,
  type AnalysisSettings,
  type ReviewDepth,
  type Severity,
} from '@commit-fit/domain'
import { defaults, inferenceDefaults, type Review } from '@commit-fit/domain'
import { patchSignals, type ReadSources } from './patch-signals.js'
import { patchReader, type PatchScan } from './patch-reader.js'
import { classifyFiles, commonScope, type Matches } from './commit-classify.js'
import { clean, describe, firstText, summarize } from './commit-describe.js'
import { Minimatch } from 'minimatch'

export { clean }

/**
 * Cache compiled globs for one commit.
 * @returns A predicate matching a Git path against any supplied pattern.
 */
export function matchRules() {
  const cache = new Map<string, Minimatch>()
  /**
   * Resolve cached globs and stop at the first match.
   * @param path - Repository path.
   * @param patterns - Candidate globs.
   * @returns Whether any pattern applies.
   */
  const matches = (path: string, patterns: string[]) =>
    patterns.some((pattern) => {
      const rule =
        cache.get(pattern) ??
        new Minimatch(pattern, {
          dot: true,
          nocase: true,
          nonegate: true,
          platform: 'linux',
        })
      cache.set(pattern, rule)
      return rule.match(path)
    })
  return matches
}

/**
 * Append a rule finding to the current analysis.
 * @param rule - Stable rule label.
 * @param detail - Evidence and recommended action.
 * @param severity - Priority assigned to the finding.
 */
type FlagFinding = (rule: string, detail: string, severity?: Severity) => void

/**
 * Tell a substantive change by its type or volume.
 * @param commit - Normalized change and volume measurements.
 * @param policy - Volume threshold.
 * @returns Whether the change fixes, adds behavior or reaches the threshold.
 */
function substantive(commit: Commit, policy: AnalysisSettings) {
  return (
    ['fix', 'regression', 'defect', 'feat'].includes(commit.type) ||
    commit.added + commit.deleted >= policy.testGap
  )
}

/**
 * Check for substantive production changes without a corresponding test path.
 * @param commit - Normalized change and volume measurements.
 * @param matches - Configured path matcher.
 * @param policy - File classifications and volume threshold.
 * @returns Whether a reviewer should verify existing coverage.
 */
function needsTestReview(
  commit: Commit,
  matches: Matches,
  policy: AnalysisSettings,
) {
  return (
    substantive(commit, policy) &&
    !commit.files.some((f) => matches(f.path, policy.tests)) &&
    commit.files.some((f) => matches(f.path, policy.code))
  )
}

type PatchEvidence = {
  readonly scanned: PatchScan
  readonly load?: ReadSources | undefined
}

/**
 * Record ordered findings without mutating the analyzed change.
 * @returns A fresh list and its append operation.
 */
function findingList() {
  const findings: Finding[] = []
  /**
   * Append a rule finding to the new commit.
   * @param rule - Stable rule label.
   * @param detail - Evidence and recommended action.
   * @param severity - Priority assigned to the finding.
   */
  function flag(rule: string, detail: string, severity: Severity = 'medium') {
    findings.push({ rule, detail, severity })
  }

  return { findings, flag }
}

/**
 * Flag a large patch and a production change without tests.
 * @param c - Normalized change and volume measurements.
 * @param matches - Compiled path matcher.
 * @param policy - Volume thresholds and path conventions.
 * @param flag - Append a finding to the current analysis.
 */
function volumeFindings(
  c: Commit,
  matches: Matches,
  policy: AnalysisSettings,
  flag: FlagFinding,
) {
  if (c.added + c.deleted >= policy.largePatch)
    flag(
      'Large patch',
      'Review in smaller sections and check rollback coverage.',
    )
  if (needsTestReview(c, matches, policy))
    flag(
      'Test gap',
      'No test path changed. Check for existing coverage or add a reproduction.',
    )
}

/**
 * Flag a change whose type reports a defect or regression.
 * @param c - Normalized change with its type.
 * @param flag - Append a finding to the current analysis.
 */
function defectFinding(c: Commit, flag: FlagFinding) {
  if (['regression', 'defect'].includes(c.type))
    flag('Defect signal', 'Confirm reproduction and regression coverage.')
}

/**
 * Name the rule of a model finding.
 * @param category - Optional defect category from the model.
 * @returns The defect rule for a defect, otherwise the general review rule.
 */
function reviewRule(category: string | undefined) {
  return category === 'defect' ? 'DIFF defect signal' : 'AI review'
}

/**
 * Normalize review text and its defect category.
 * @param flag - Append a finding to the current analysis.
 * @param ai - Optional model review.
 */
function appendReview(flag: FlagFinding, ai?: Review | null) {
  for (const f of ai ? ai.findings : [])
    flag(reviewRule(f.category), clean(f.detail), f.severity)
}

/**
 * Collect change-level signals without mutating the source commit.
 * @param c - Normalized change and volume measurements.
 * @param matches - Compiled path matcher.
 * @param policy - Enabled checks and thresholds.
 * @param evidence - Diff evidence and optional post-image reader for syntax checks.
 * @param ai - Optional model findings.
 * @returns Findings in rule order.
 */
function changeFindings(
  c: Commit,
  matches: Matches,
  policy: AnalysisSettings,
  evidence: PatchEvidence,
  ai?: Review | null,
) {
  const { findings, flag } = findingList()
  if (c.parents.length > 1) return findings
  volumeFindings(c, matches, policy, flag)
  for (const signal of patchSignals(
    c.files,
    evidence.scanned.candidates,
    policy,
    matches,
    evidence.load,
  ))
    findings.push(signal)
  defectFinding(c, flag)
  appendReview(flag, ai)
  return findings
}

/**
 * Scan the original patch for changed ranges and signal candidates.
 * @param input - Original patch.
 * @returns Ranges, symbols and candidates in file order.
 * @throws When a changed line has no matching file.
 */
function scanPatch(input: Patch) {
  const reader = patchReader(input.files, 0)
  for (const line of input.diff.split('\n')) reader.accept(line)
  return reader.result()
}

/**
 * Copy the scanned ranges of one file onto the matching commit file.
 * @param target - Commit file at the same position, if any.
 * @param file - Scanned path and ranges.
 * @throws For a missing or differently named commit file.
 */
function attachRanges(
  target: ChangedFile | undefined,
  file: Pick<ChangedFile, 'path' | 'ranges'>,
) {
  if (target?.path !== file.path) throw Error('Patch file order mismatch')
  target.ranges = file.ranges.map((range) => ({ ...range }))
}

/**
 * Attach independent ranges from an earlier scan or the original patch.
 * @param c - Newly constructed change.
 * @param input - Original patch.
 * @param prior - Optional precomputed ranges.
 * @returns Validated scan with matching paths.
 * @throws For mismatched file counts or paths.
 */
function readRanges(c: Commit, input: Patch, prior?: PatchScan) {
  const scanned = prior ?? scanPatch(input)
  if (scanned.files.length !== c.files.length)
    throw Error('Patch file count mismatch')
  scanned.files.forEach((file, index) => {
    attachRanges(c.files[index], file)
  })
  return scanned
}

/**
 * Identify explicit references in Git trailers.
 * @param message - Original commit message.
 * @returns Fix and revert targets in message order.
 */
function linkedRevisions(message: string): CommitLink[] {
  return Array.from(
    message.matchAll(
      /^(This reverts commit|Fixes:|Reverts:)\s+([a-f0-9]{7,64})\b/gim,
    ),
    // Both groups are mandatory, so the conversions only narrow the type.
    (m) => ({
      kind: /fix/i.test(String(m[1])) ? 'fix' : 'revert',
      target: String(m[2]).toLowerCase(),
    }),
  )
}

/**
 * Report how much of the diff a model review covered.
 * @param ai - Validated model response when available.
 * @param diff - Complete patch text.
 * @param maxDiffChars - Review truncation threshold.
 * @returns Rules without a review, partial for a truncated diff, otherwise full.
 */
function reviewDepth(
  ai: Review | null | undefined,
  diff: string,
  maxDiffChars: number,
): ReviewDepth {
  if (!ai) return 'rules'
  return diff.length > maxDiffChars ? 'partial' : 'full'
}

/**
 * Classify the changed paths and build the commit before patch evidence is attached.
 * @param input - Revision metadata and file statistics.
 * @param matches - Compiled path matcher.
 * @param policy - Analysis rules.
 * @param maxDiffChars - Review truncation threshold.
 * @param ai - Validated model response when available.
 * @returns The commit without its summary and findings.
 */
function draft(
  input: Patch,
  matches: Matches,
  policy: AnalysisSettings,
  maxDiffChars: number,
  ai?: Review | null,
): Commit {
  const { message, diff, files: raw, ...metadata } = input
  const { files, paths, tags } = classifyFiles(raw, matches, policy)
  const shared = commonScope(paths, matches, policy)
  return {
    ...metadata,
    tags,
    files,
    ...describe(input, files, shared, ai),
    added: files.reduce((n, f) => n + f.added, 0),
    deleted: files.reduce((n, f) => n + f.deleted, 0),
    author: firstText(input.name, input.email.toLowerCase()),
    summary: '',
    links: linkedRevisions(message),
    findings: [],
    reviewed: reviewDepth(ai, diff, maxDiffChars),
  }
}

/**
 * Use a supplied option or its default.
 * @param value - Optional caller value.
 * @param fallback - Default for an omitted value.
 * @returns The value when supplied, otherwise the default.
 */
function option<T>(value: T | undefined, fallback: T) {
  return value ?? fallback
}

/**
 * Combine path rules, patch evidence and optional review into one commit.
 * @param input - Revision metadata and file statistics.
 * @param ai - Validated model response when available.
 * @param policy - Analysis rules.
 * @param maxDiffChars - Review truncation threshold.
 * @param evidence - Optional precomputed ranges with a batched source reader for syntax checks.
 * @returns A normalized commit with title, classification, findings and ranges.
 * @throws If the patch and file statistics disagree.
 */
export function analyze(
  input: Patch,
  ai?: Review | null,
  policy?: AnalysisSettings,
  maxDiffChars?: number,
  evidence?: Partial<PatchEvidence>,
): Commit {
  const rules = option(policy, defaults.analysis)
  const limit = option(maxDiffChars, inferenceDefaults.maxDiffChars)
  const given = option(evidence, {})
  const matches = matchRules()
  const c = draft(input, matches, rules, limit, ai)
  const scanned = readRanges(c, input, given.scanned)
  c.summary = ai?.summary || summarize(c, scanned.symbols)
  c.findings = changeFindings(
    c,
    matches,
    rules,
    { scanned, load: given.load },
    ai,
  )
  return c
}
