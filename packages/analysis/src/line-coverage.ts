/** @file Join Istanbul statement-start lines to Git paths and exact added ranges. */
import { relative, resolve, isAbsolute, sep } from 'node:path'
import { z } from 'zod'
import type { Commit } from '@commit-fit/domain'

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

const lineMap = z.record(
  z.string(),
  z.object({
    statementMap: z.record(
      z.string(),
      z.object({ start: z.object({ line: z.int().positive() }) }),
    ),
    s: z.record(z.string(), z.int().nonnegative()),
  }),
)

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
    const path = relative(root, resolve(root, name)).split(sep).join('/')
    if (path.startsWith('../') || isAbsolute(path)) continue
    if (result.has(path)) throw Error(`Duplicate coverage path ${path}`)
    const lines = new Map<number, number>()
    for (const [id, statement] of Object.entries(entry.statementMap)) {
      const hits = entry.s[id]
      if (hits === undefined) throw Error(`Missing statement count for ${path}`)
      const line = statement.start.line
      lines.set(line, Math.max(hits, lines.get(line) ?? 0))
    }
    result.set(path, lines)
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
 * Intersect measured lines with ascending Git hunks without expanding large ranges.
 * @param lines - Recorded counters for this revision and path, when available.
 * @param ranges - Ordered change ranges in the new source.
 * @returns File totals and missed added lines, or unknown if no executable lines were measured.
 */
export function lineEvidence(
  lines: ReadonlyMap<number, number> | undefined,
  ranges: Commit['files'][number]['ranges'],
): LineEvidence {
  if (!lines?.size) return { status: CoverageStatus.Unknown }
  const missedAdded: number[] = []
  let covered = 0,
    added = 0,
    index = 0
  for (const [line, hits] of [...lines].sort(([a], [b]) => a - b)) {
    if (hits) covered++
    let range = ranges[index]
    while (range && line >= range.newStart + range.added)
      range = ranges[++index]
    if (!range || line < range.newStart) continue
    added++
    if (!hits) missedAdded.push(line)
  }
  return {
    status: measuredStatus(covered, lines.size),
    covered,
    total: lines.size,
    added,
    missedAdded,
  }
}
