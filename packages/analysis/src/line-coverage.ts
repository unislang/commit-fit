/** @file Join Istanbul statement-start lines to Git paths and exact added ranges. */
import { relative, resolve, isAbsolute, sep } from 'node:path'
import { z } from 'zod'
import type { ChangedRange } from '@commit-fit/domain'

/** Stable values used by the impact JSON output and its renderers. */
export enum CoverageStatus {
  Unknown = 'unknown',
  Zero = 'zero',
  Partial = 'partial',
  Full = 'full',
}

/** Unknown coverage carries no counters. Only measured files can have missed lines. */
export type LineEvidence =
  | { readonly status: CoverageStatus.Unknown }
  | {
      readonly status:
        CoverageStatus.Zero | CoverageStatus.Partial | CoverageStatus.Full
      readonly covered: number
      readonly total: number
      readonly added: number
      readonly missedAdded: readonly number[]
    }

const fileCoverage = z.object({
  statementMap: z.record(
    z.string(),
    z.object({ start: z.object({ line: z.int().positive() }) }),
  ),
  s: z.record(z.string(), z.int().nonnegative()),
})
const lineMap = z.record(z.string(), fileCoverage)
type FileCoverage = z.infer<typeof fileCoverage>
type MeasuredLine = readonly [line: number, hits: number]

/**
 * Express a coverage file name relative to the checkout.
 * @param root - Absolute checkout root used when collecting coverage.
 * @param name - Absolute or root-relative file name from the report.
 * @returns The repository path, or undefined for a file outside the checkout.
 */
function repositoryPath(root: string, name: string) {
  const path = relative(root, resolve(root, name)).split(sep).join('/')
  return path.startsWith('../') || isAbsolute(path) ? undefined : path
}

/**
 * Reject a path that already has line counters.
 * @param result - Counters collected so far.
 * @param path - Repository-relative path.
 * @returns The unchanged path.
 * @throws If the path was already recorded.
 */
function unique(result: ReadonlyMap<string, unknown>, path: string) {
  if (result.has(path)) throw Error(`Duplicate coverage path ${path}`)
  return path
}

/**
 * Read the counter of one statement.
 * @param entry - Istanbul record of one file.
 * @param id - Statement identifier.
 * @param path - Repository-relative path for the failure message.
 * @returns Recorded hits.
 * @throws If the statement has no counter.
 */
function hitsOf(entry: FileCoverage, id: string, path: string) {
  const hits = entry.s[id]
  if (hits === undefined) throw Error(`Missing statement count for ${path}`)
  return hits
}

/**
 * Keep the highest statement counter on each start line.
 * @param entry - Istanbul record of one file.
 * @param path - Repository-relative path for failure messages.
 * @returns Hits by executable line.
 * @throws If a statement has no counter.
 */
function statementLines(entry: FileCoverage, path: string) {
  const lines = new Map<number, number>()
  for (const [id, statement] of Object.entries(entry.statementMap)) {
    const line = statement.start.line
    lines.set(line, Math.max(hitsOf(entry, id, path), lines.get(line) ?? 0))
  }
  return lines
}

/**
 * Collapse statement counters on each executable line, preserving measured zeroes.
 * @param data - Parsed Istanbul coverage-final.json.
 * @param root - Absolute checkout root used when collecting coverage.
 * @returns Per-file line counters keyed by repository-relative path.
 * @throws On malformed counters, duplicate paths or invalid line numbers.
 */
export function lineCoverage(data: unknown, root: string) {
  const result = new Map<string, Map<number, number>>()
  for (const [name, entry] of Object.entries(lineMap.parse(data))) {
    const path = repositoryPath(root, name)
    if (path !== undefined)
      result.set(unique(result, path), statementLines(entry, path))
  }
  return result
}

/**
 * Classify a file with at least one executable line.
 * @param covered - Lines with at least one hit.
 * @param total - Instrumented lines in the file.
 * @returns The extent of execution among measured lines.
 */
function measuredStatus(covered: number, total: number) {
  if (covered === 0) return CoverageStatus.Zero
  return covered === total ? CoverageStatus.Full : CoverageStatus.Partial
}

/**
 * Check whether a line lies past the end of a change range.
 * @param range - Candidate range, or undefined after the last one.
 * @param line - Measured line number.
 * @returns Whether the search should move on to the next range.
 */
function ended(range: ChangedRange | undefined, line: number) {
  return range !== undefined && line >= range.newStart + range.added
}

/**
 * Check whether a line has reached the start of the current change range.
 * @param range - First range not yet ended, or undefined after the last one.
 * @param line - Measured line number.
 * @returns Whether the range contains the line.
 */
function started(range: ChangedRange | undefined, line: number) {
  return range !== undefined && line >= range.newStart
}

/**
 * Keep the measured lines inside ascending Git hunks in a single pass.
 * @param measured - Line counters in ascending line order.
 * @param ranges - Ordered change ranges in the new source.
 * @returns Counters of the added lines.
 */
function addedLines(measured: readonly MeasuredLine[], ranges: ChangedRange[]) {
  let index = 0
  return measured.filter(([line]) => {
    while (ended(ranges[index], line)) index++
    return started(ranges[index], line)
  })
}

/**
 * Intersect measured lines with ascending Git hunks without expanding large ranges.
 * @param lines - Recorded counters for this revision and path, when available.
 * @param ranges - Ordered change ranges in the new source.
 * @returns File totals and missed added lines, or unknown if no executable lines were measured.
 */
export function lineEvidence(
  lines: ReadonlyMap<number, number> | undefined,
  ranges: ChangedRange[],
): LineEvidence {
  if (!lines?.size) return { status: CoverageStatus.Unknown }
  const measured = [...lines].sort(([a], [b]) => a - b)
  const added = addedLines(measured, ranges)
  const covered = measured.filter(([, hits]) => hits > 0).length
  return {
    status: measuredStatus(covered, lines.size),
    covered,
    total: lines.size,
    added: added.length,
    missedAdded: added.filter(([, hits]) => !hits).map(([line]) => line),
  }
}
