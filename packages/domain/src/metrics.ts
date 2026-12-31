/** @file Share search and grouping semantics between CLI queries and browser charts. */

import type { ChangedFile, Commit, Complexity, Observation } from './report.js'
import { defaults } from './settings.js'

type Ranges = typeof defaults.ranges
type Projection = (c: Commit, ranges: Ranges) => string[]

/**
 * Test optional text values for a lower-case search term.
 * @param values - Candidate texts, where absent values never match.
 * @param term - Lower-case search term.
 * @returns Whether any value contains the term.
 */
function hasTerm(values: readonly (string | undefined)[], term: string) {
  return values.some((value) => (value ?? '').toLowerCase().includes(term))
}
/**
 * Search the names, kinds and advice of structural observations.
 * @param term - Lower-case search term.
 * @param observations - Observations recorded for a file, when any.
 * @returns Whether any observation mentions the term.
 */
function observationsMatch(
  term: string,
  observations: readonly Observation[] = [],
) {
  return observations.some((o) => hasTerm([o.name, o.kind, o.advice], term))
}
/**
 * Search measured observations and function names of one file.
 * @param complexity - Complexity measurements, absent for unmeasured files.
 * @param term - Lower-case search term.
 * @returns Whether an observation or function name mentions the term.
 */
function complexityMatches(complexity: Complexity | undefined, term: string) {
  if (!complexity) return false
  return (
    observationsMatch(term, complexity.observations) ||
    complexity.functions.some((fn) => hasTerm([fn.name], term))
  )
}
/**
 * Search a changed file's path, language, area and measurements.
 * @param f - Changed file to inspect.
 * @param term - Lower-case search term.
 * @returns Whether any file field mentions the term.
 */
function fileMatches(f: ChangedFile, term: string) {
  return (
    hasTerm([f.path, f.language, f.area], term) ||
    complexityMatches(f.complexity, term)
  )
}
/**
 * Search whole-commit metadata and labels.
 * @param c - Commit to inspect.
 * @param term - Lower-case search term.
 * @returns Whether any metadata field or label mentions the term.
 */
function metadataMatches(c: Commit, term: string) {
  const labels = [c.tags, c.managers, c.libraries, c.tools, c.trailers]
  return (
    hasTerm(
      [c.id, c.name, c.email, c.author, c.title, c.subject, c.date],
      term,
    ) ||
    hasTerm([c.summary, c.type, c.scope, c.feature], term) ||
    labels.some((list) => hasTerm(list ?? [], term))
  )
}
/**
 * Search every searchable field of a commit for a normalized term.
 * @param c - Commit to inspect.
 * @param term - Lower-case search term.
 * @returns Whether metadata, a file or a finding mentions the term.
 */
function commitMatches(c: Commit, term: string) {
  return (
    metadataMatches(c, term) ||
    c.files.some((f) => fileMatches(f, term)) ||
    c.findings.some((f) => hasTerm([f.rule, f.detail, f.severity], term))
  )
}
/**
 * Search commit metadata, paths, observations and findings without regard to case.
 * @param c - Commit to inspect.
 * @param query - Search text.
 * @returns True for an empty query or any matching field.
 */
export function matchesSearch(c: Commit, query: string): boolean {
  const term = query.trim().toLowerCase()
  return term === '' || commitMatches(c, term)
}
export const { files: fileBounds, lines: lineBounds } = defaults.ranges
/**
 * Find where the interval ending at a given bound begins.
 * @param bounds - Ascending upper bounds.
 * @param index - Position of the interval's upper bound.
 * @returns Zero for the first interval, otherwise one past the previous bound.
 */
function lowerBound(bounds: readonly number[], index: number) {
  const previous = bounds[index - 1]
  return previous === undefined ? 0 : previous + 1
}
/**
 * Assign a nonnegative count to an inclusive display interval.
 * @param n - Observed count.
 * @param bounds - Ascending upper bounds.
 * @returns Range label including an open-ended final interval.
 */
export function bucket(n: number, bounds: readonly number[]) {
  const index = bounds.findIndex((limit) => n <= limit)
  const end = bounds[index]
  if (end === undefined)
    return lowerBound(bounds, bounds.length).toLocaleString('en-US') + '+'
  const start = lowerBound(bounds, index)
  return start === end ? String(end) : String(start) + '–' + String(end)
}
/**
 * Label a commit by size unless its diff was unavailable.
 * @param c - Source revision.
 * @param n - Observed file or line count.
 * @param bounds - Ascending upper bounds.
 * @returns One interval label, or none without a diff.
 */
function sized(c: Commit, n: number, bounds: readonly number[]) {
  return c.diffUnavailable ? [] : [bucket(n, bounds)]
}
const projections: ReadonlyMap<string, Projection> = new Map<
  string,
  Projection
>([
  ['Files', (c, ranges) => sized(c, c.files.length, ranges.files)],
  ['Lines', (c, ranges) => sized(c, c.added + c.deleted, ranges.lines)],
  ['Folder', (c) => c.files.map((f) => f.folder)],
  ['File', (c) => c.files.map((f) => f.path)],
  ['Area', (c) => c.files.map((f) => f.area)],
  ['Project', (c) => [...new Set(c.files.map((f) => f.project ?? '.'))]],
  [
    'Language',
    (c) => [
      ...new Set(c.files.flatMap((f) => (f.language ? [f.language] : []))),
    ],
  ],
  ['Commit', (c) => [c.id]],
  ['Month', (c) => [c.date.slice(0, 7)]],
  ['Feature', (c) => [c.feature]],
  ['Type', (c) => [c.type]],
  ['Tag', (c) => [...(c.tags ?? [])]],
  ['Manager', (c) => [...(c.managers ?? [])]],
  ['Tool', (c) => [...(c.tools ?? [])]],
  ['Library', (c) => [...(c.libraries ?? [])]],
  ['Author', (c) => [c.author]],
])
/**
 * Expand a commit into distinct grouping labels for a selected dimension.
 * @param c - Commit to project.
 * @param k - Requested dimension.
 * @param ranges - Configured line and file intervals.
 * @returns Grouping labels detached from the source arrays.
 * @throws For an unknown dimension.
 */
export const keys = (
  c: Commit,
  k: string,
  ranges = defaults.ranges,
): string[] => {
  const project = projections.get(k)
  if (!project) throw Error('Unknown dimension')
  return project(c, ranges)
}
