/** @file Measure what one revision, and each file it touched, contributes to every health concern. */

import type { ChangedFile, Commit } from '@commit-fit/domain'

export type ConcernKey =
  'complexity' | 'findings' | 'corrective' | 'untested' | 'churn'
export const concernKeys = [
  'complexity',
  'findings',
  'corrective',
  'untested',
  'churn',
] as const satisfies readonly ConcernKey[]

export type EventKey = Exclude<ConcernKey, 'complexity'>
export const eventKeys = [
  'findings',
  'corrective',
  'untested',
  'churn',
] as const satisfies readonly EventKey[]

/** One file revision placed on the shared period axis with its share of each concern. */
export interface Change {
  period: number
  id: string
  added: number
  deleted: number
  after: number | null
  delta: number
  findings: number
  corrective: number
  untested: number
  churn: number
}

/** What one period contributed to a concern, with the revisions behind it. */
export interface Beat {
  amount: number
  commits: string[]
}

/** Every counted concern for one period. */
export type Pulse = Record<EventKey, Beat>

const correctiveTypes = new Set(['fix', 'regression', 'revert', 'defect'])

/**
 * Decide whether a revision corrects earlier work.
 * @param commit - Revision to inspect.
 * @returns True for fix, regression, revert and defect types.
 */
export function isCorrective(commit: Commit) {
  return correctiveTypes.has(commit.type)
}

/**
 * Decide whether a revision changed production source.
 * @param commit - Revision to inspect.
 * @returns True when at least one changed file has the source role.
 */
export function changesSource(commit: Commit) {
  return commit.files.some((file) => file.role === 'source')
}

/**
 * Decide whether a revision changed production source without changing any test file.
 * @param commit - Revision to inspect.
 * @returns True for a source change that arrived with no test change.
 */
export function lacksTests(commit: Commit) {
  return (
    changesSource(commit) && !commit.files.some((file) => file.role === 'test')
  )
}

/**
 * Count the findings tied to each path.
 * @param commit - Revision to inspect.
 * @returns Number of located findings per path.
 */
function locatedCounts(commit: Commit) {
  const located = new Map<string, number>()
  const paths = commit.findings.flatMap((f) =>
    f.location ? [f.location.path] : [],
  )
  for (const path of paths) located.set(path, (located.get(path) ?? 0) + 1)
  return located
}

/**
 * Derive the revision-wide facts shared by each of its file changes.
 * Inventory baselines describe existing content, so they count toward no concern.
 * @param commit - Revision to inspect.
 * @returns Findings per located path and whether the revision counts as corrective or untested.
 */
export function commitFacts(commit: Commit) {
  const counted = !commit.baseline
  return {
    located: locatedCounts(commit),
    counted,
    corrective: Number(counted && isCorrective(commit)),
    untested: Number(counted && lacksTests(commit)),
  }
}

export type Facts = ReturnType<typeof commitFacts>

/**
 * Read a file's measured complexity after a revision.
 * @param file - Changed file.
 * @returns The level, or null when the file was not measured.
 */
const levelOf = (file: ChangedFile) => file.complexity?.after ?? null

/**
 * Read a file's measured complexity change in a revision.
 * @param file - Changed file.
 * @returns The net change, or zero when the file was not measured.
 */
const deltaOf = (file: ChangedFile) => file.complexity?.delta ?? 0

/**
 * Give a file its share of a counted revision.
 * @param file - Changed file.
 * @param facts - Revision-wide facts from {@link commitFacts}.
 * @returns Complexity, findings, corrective, untested and churn amounts.
 */
function shares(file: ChangedFile, facts: Facts) {
  return {
    delta: deltaOf(file),
    findings: facts.located.get(file.path) ?? 0,
    corrective: facts.corrective,
    untested: file.role === 'source' ? facts.untested : 0,
    churn: file.added + file.deleted,
  }
}

const uncounted = {
  delta: 0,
  findings: 0,
  corrective: 0,
  untested: 0,
  churn: 0,
}

/**
 * Place one changed file on the period axis with its share of each concern.
 * @param commit - Revision that changed the file.
 * @param file - Changed file.
 * @param period - Period position of the revision.
 * @param facts - Revision-wide facts from {@link commitFacts}.
 * @returns The file revision with complexity, findings, corrective, untested and churn amounts.
 */
export function fileChange(
  commit: Commit,
  file: ChangedFile,
  period: number,
  facts: Facts,
): Change {
  return {
    period,
    id: commit.id,
    added: file.added,
    deleted: file.deleted,
    after: levelOf(file),
    ...(facts.counted ? shares(file, facts) : uncounted),
  }
}

/**
 * Read what a file revision contributes to one concern.
 * @param change - File revision.
 * @param key - Concern to read.
 * @returns Net complexity change, or the counted amount for any other concern.
 */
export function amount(change: Change, key: ConcernKey) {
  return key === 'complexity' ? change.delta : change[key]
}

/**
 * Start a period with nothing counted.
 * @returns An empty tally for every counted concern.
 */
export function emptyPulse(): Pulse {
  return {
    findings: { amount: 0, commits: [] },
    corrective: { amount: 0, commits: [] },
    untested: { amount: 0, commits: [] },
    churn: { amount: 0, commits: [] },
  }
}

/**
 * Read what one revision contributes to each counted concern.
 * @param commit - Revision inside the period.
 * @param facts - Revision-wide facts from {@link commitFacts}.
 * @returns One amount per counted concern.
 */
function commitAmounts(commit: Commit, facts: Facts): Record<EventKey, number> {
  return {
    findings: facts.counted ? commit.findings.length : 0,
    corrective: facts.corrective,
    untested: facts.untested,
    churn: facts.counted ? commit.added + commit.deleted : 0,
  }
}

/**
 * Add one revision to its period, counting the revision once however many files it touched.
 * @param pulse - Period tally, updated in place.
 * @param commit - Revision inside the period.
 * @param facts - Revision-wide facts from {@link commitFacts}.
 */
export function tally(pulse: Pulse, commit: Commit, facts: Facts) {
  const amounts = commitAmounts(commit, facts)
  for (const key of eventKeys.filter((k) => amounts[k] > 0)) {
    pulse[key].amount += amounts[key]
    pulse[key].commits.push(commit.id)
  }
}
