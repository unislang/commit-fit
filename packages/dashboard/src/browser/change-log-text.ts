/** @file Format change log summaries and details for the report locale, without touching the DOM. */

import { keys, type Commit } from '@commit-fit/domain'
import { number, text } from './locale.js'

/** One line of display text and its optional style class. */
export type Line = { text: string; cls?: string }

/** Before, after and change of a measured score. */
export type Transition = { before: number; after: number; delta: number }

const contextFields = [
  ['Project', 'logFieldProject'],
  ['Language', 'logFieldLanguage'],
  ['Manager', 'logFieldManager'],
  ['Tool', 'logFieldTool'],
  ['Library', 'logFieldLibrary'],
] as const

const shownValues = 12

/**
 * Format a score transition and its signed delta.
 * @param value - Before, after and change values.
 * @param signed - Formatter for signed deltas shared with the complexity table.
 * @returns Text such as `3 → 5 (+2)`.
 */
export function transition(
  value: Transition,
  signed: (delta: number) => string,
) {
  return (
    number(value.before) +
    ' → ' +
    number(value.after) +
    ' (' +
    signed(value.delta) +
    ')'
  )
}

/**
 * Describe the size, complexity and alerts of a commit for its summary row.
 * @param c - Commit to summarize.
 * @param signed - Formatter for signed deltas.
 * @returns Statistic lines in display order.
 */
export function summaryStats(c: Commit, signed: (delta: number) => string) {
  const lines: Line[] = [
    c.diffUnavailable
      ? { text: text('logDiffUnavailable'), cls: 'warn' }
      : {
          text: text('logFileStats', {
            files: c.files.length,
            lines: number(c.added + c.deleted),
            added: number(c.added),
            deleted: number(c.deleted),
          }),
          cls: 'mono',
        },
  ]
  if (c.complexity)
    lines.push({
      text: c.baseline
        ? text('logBaselineScore', { score: number(c.complexity.after) })
        : text('logScoreDelta', { delta: signed(c.complexity.delta) }),
      cls: 'mono',
    })
  if (c.findings.length)
    lines.push({
      text: text('logAlerts', { count: c.findings.length }),
      cls: 'warn',
    })
  return lines
}

/**
 * Describe a commit's identity, review scope and complexity for its expanded row.
 * @param c - Commit to describe.
 * @param signed - Formatter for signed deltas.
 * @returns Detail lines in display order.
 */
export function detailLines(c: Commit, signed: (delta: number) => string) {
  const lines: Line[] = []
  const { complexity } = c
  if (complexity) {
    const counts = {
      measured: number(complexity.measured),
      files: number(c.files.length),
    }
    lines.push({
      text: c.baseline
        ? text('logComplexityBaseline', {
            ...counts,
            score: number(complexity.after),
          })
        : text('logComplexityChange', {
            ...counts,
            change: transition(complexity, signed),
          }),
    })
  }
  lines.push({ text: c.id + ' · ' + c.subject })
  lines.push({ text: c.feature + ' · ' + c.reviewed + ' · ' + c.summary })
  if (c.reviewed === 'partial')
    lines.push({ text: text('logPartialReview'), cls: 'warn' })
  return lines
}

/**
 * Summarize project metadata without listing every dependency or tool.
 * @param c - Revision with inferred project data.
 * @returns One line per populated field, showing at most twelve values.
 */
export function contextLines(c: Commit) {
  return contextFields.flatMap(([field, label]) => {
    const values = keys(c, field)
    if (!values.length) return []
    const shown = {
      field: text(label),
      values: values.slice(0, shownValues).join(', '),
    }
    return [
      values.length > shownValues
        ? text('logContextMore', {
            ...shown,
            more: number(values.length - shownValues),
          })
        : text('logContext', shown),
    ]
  })
}

/**
 * Describe the visible window of a paged commit list.
 * @param start - Zero-based index of the first visible commit.
 * @param end - Index after the last visible commit.
 * @param total - Commits in the selection.
 * @returns Text such as `1–50 of 120 commits`.
 */
export function windowStatus(start: number, end: number, total: number) {
  return text('logWindow', {
    start: number(start + 1),
    end: number(end),
    total: number(total),
  })
}
