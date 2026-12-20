/** @file Export review decisions and file attribution as independent, spreadsheet-readable tables. */
import { gradeAreas, type RepositoryGrade } from './grade.js'
import type { Entry } from './query.js'
import type { ReviewItem } from './review-history.js'

type Cell = string | number | undefined

/**
 * Quote text and neutralize spreadsheet formulas including after leading whitespace.
 * @param value - Git or review text, a measured number, or an unavailable value.
 * @returns One CSV field with missing measurements left blank.
 */
function cell(value: Cell) {
  if (value === undefined) return ''
  if (typeof value === 'number') return String(value)
  const prefix = /^(?:[\t\r\n]|\s*[=+@-])/.test(value) ? "'" : ''
  return '"' + prefix + value.replaceAll('"', '""') + '"'
}

/**
 * Build a CSV document with stable record endings and a UTF-8 byte order mark.
 * @param header - Ordered field names.
 * @param rows - Values in the declared column order.
 * @returns Encoded table, including the header for an empty selection.
 */
function csv(header: string, rows: Cell[][]) {
  return (
    '\uFEFF' +
    header +
    '\r\n' +
    rows.map((row) => row.map(cell).join(',') + '\r\n').join('')
  )
}

/**
 * Export historical observations in review order without copying source patches.
 * @param queue - Ranked observations, including later measured reductions.
 * @returns Review evidence with separate fields for priority and severity.
 */
export function findingsCsv(queue: readonly ReviewItem[]) {
  return csv(
    'commit,priority,severity,rule,path,line,symbol,before,after,occurrences,later_commit,later_score,detail,reason',
    queue.map((f) => [
      f.id,
      f.priority,
      f.severity,
      f.rule,
      f.location?.path,
      f.location?.line,
      f.location?.symbol,
      f.location?.before,
      f.location?.after,
      f.occurrences,
      f.later?.id,
      f.later?.after,
      f.detail,
      f.reason,
    ]),
  )
}

/**
 * Export each changed path once with disjoint counts of supporting commits.
 * @param files - File history rows with optional evidence for legacy reports.
 * @returns Path, touch count and attribution counts, with unknowns left blank.
 */
export function fileEvidenceCsv(files: readonly Entry[]) {
  return csv(
    'path,touches,direct,associated_only',
    files.map((f) => [
      f.label,
      f.value,
      f.fileEvidence?.direct,
      f.fileEvidence?.associatedOnly,
    ]),
  )
}

/**
 * Export both grading windows and per-area evidence counts with unknown rates left blank.
 * @param result - Full repository assessment.
 * @returns A stable two-window CSV table.
 */
export function gradeCsv(result: RepositoryGrade) {
  return csv(
    'version,window,from_exclusive,through,overall,confidence,movement,area,grade,possible,measured,flagged,adverse_percent,critical',
    (['current', 'previous'] as const).flatMap((key) => {
      const period = result[key]
      return gradeAreas.map((area) => {
        const value = period.areas[area]
        return [
          result.policy.version,
          key,
          period.fromExclusive ?? undefined,
          period.through ?? undefined,
          period.grade,
          period.confidence,
          key === 'current' ? result.movement : undefined,
          area,
          value.grade,
          value.possible,
          value.measured.length,
          value.flagged.length,
          value.rate ?? undefined,
          value.critical.length,
        ]
      })
    }),
  )
}
