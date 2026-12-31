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
  return quoted(value)
}

/**
 * Quote text, escape embedded quotes and prefix anything a spreadsheet would evaluate.
 * @param value - Git or review text.
 * @returns One quoted CSV field.
 */
function quoted(value: string) {
  const prefix = /^(?:[\t\r\n]|\s*[=+@-])/.test(value) ? "'" : ''
  return '"' + prefix + value.replaceAll('"', '""') + '"'
}

/**
 * Read named fields from an optional record.
 * @param record - Evidence that older reports may lack.
 * @param keys - Fields in column order.
 * @returns One value per field, each unavailable when the record is absent.
 */
function fields<T, K extends keyof T>(
  record: T | undefined,
  keys: readonly K[],
) {
  return keys.map((key) => record?.[key])
}

/**
 * Leave an unmeasured value blank.
 * @param value - Measurement, or null when unknown.
 * @returns The measurement, or an unavailable cell.
 */
function known<T>(value: T | null) {
  return value ?? undefined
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
      ...fields(f.location, ['path', 'line', 'symbol', 'before', 'after']),
      f.occurrences,
      ...fields(f.later, ['id', 'after']),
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
          known(period.fromExclusive),
          known(period.through),
          period.grade,
          period.confidence,
          key === 'current' ? result.movement : undefined,
          area,
          value.grade,
          value.possible,
          value.measured.length,
          value.flagged.length,
          known(value.rate),
          value.critical.length,
        ]
      })
    }),
  )
}
