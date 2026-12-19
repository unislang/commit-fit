/** @file Share search and grouping semantics between CLI queries and browser charts. */

import type { Commit } from './report.js'
/**
 * Search commit metadata, paths, observations and findings without regard to case.
 * @param c - Commit to inspect.
 * @param query - Search text.
 * @returns True for an empty query or any matching field.
 */
export function matchesSearch(c: Commit, query: string): boolean {
  const term = query.trim().toLowerCase()
  if (!term) return true
  const fields = [
    c.id,
    c.name,
    c.email,
    c.author,
    c.title,
    c.subject,
    c.date,
    c.summary,
    c.type,
    c.scope,
    c.feature,
    ...(c.tags ?? []),
    ...(c.managers ?? []),
    ...(c.libraries ?? []),
    ...(c.tools ?? []),
    ...(c.trailers ?? []),
  ]
  return (
    fields.some((v) => v.toLowerCase().includes(term)) ||
    c.files.some(
      (f) =>
        f.path.toLowerCase().includes(term) ||
        f.language?.toLowerCase().includes(term) ||
        f.area.toLowerCase().includes(term) ||
        f.complexity?.observations?.some((o) =>
          [o.name, o.kind, o.advice].some((x) =>
            x.toLowerCase().includes(term),
          ),
        ) ||
        f.complexity?.functions.some((fn) =>
          fn.name.toLowerCase().includes(term),
        ),
    ) ||
    c.findings.some((f) =>
      [f.rule, f.detail, f.severity].some((v) =>
        v.toLowerCase().includes(term),
      ),
    )
  )
}
import { defaults } from './settings.js'
export const { files: fileBounds, lines: lineBounds } = defaults.ranges
/**
 * Assign a nonnegative count to an inclusive display interval.
 * @param n - Observed count.
 * @param bounds - Ascending upper bounds.
 * @returns Range label including an open-ended final interval.
 */
export function bucket(n: number, bounds: readonly number[]) {
  let start = 0
  for (const end of bounds) {
    if (n <= end)
      return start === end ? String(end) : String(start) + '–' + String(end)
    start = end + 1
  }
  return start.toLocaleString('en-US') + '+'
}
/**
 * Read whole-commit labels independently of path availability.
 * @param c - Source revision.
 * @param k - Requested dimension.
 * @returns Labels for the selected metadata field.
 * @throws For an unknown dimension.
 */
function metadataKeys(c: Commit, k: string): string[] {
  if (k === 'Commit') return [c.id]
  if (k === 'Month') return [c.date.slice(0, 7)]
  if (k === 'Feature') return [c.feature]
  if (k === 'Type') return [c.type]
  if (k === 'Tag') return [...(c.tags ?? [])]
  if (k === 'Manager') return [...(c.managers ?? [])]
  if (k === 'Tool') return [...(c.tools ?? [])]
  if (k === 'Library') return [...(c.libraries ?? [])]
  if (k === 'Author') return [c.author]
  throw Error('Unknown dimension')
}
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
  if (k === 'Files' || k === 'Lines') {
    if (c.diffUnavailable) return []
    return k === 'Files'
      ? [bucket(c.files.length, ranges.files)]
      : [bucket(c.added + c.deleted, ranges.lines)]
  }
  if (k === 'Folder') return c.files.map((f) => f.folder)
  if (k === 'File') return c.files.map((f) => f.path)
  if (k === 'Area') return c.files.map((f) => f.area)
  if (k === 'Project') return [...new Set(c.files.map((f) => f.project ?? '.'))]
  if (k === 'Language')
    return [
      ...new Set(c.files.flatMap((f) => (f.language ? [f.language] : []))),
    ]
  return metadataKeys(c, k)
}
