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
  return [sizeLine(c), ...scoreLines(c, signed), ...alertLines(c)]
}

/**
 * Describe the changed files and lines, or warn that the diff is missing.
 * @param c - Commit to summarize.
 * @returns One size line.
 */
function sizeLine(c: Commit): Line {
  if (c.diffUnavailable)
    return { text: text('logDiffUnavailable'), cls: 'warn' }
  return {
    text: text('logFileStats', {
      files: c.files.length,
      lines: number(c.added + c.deleted),
      added: number(c.added),
      deleted: number(c.deleted),
    }),
    cls: 'mono',
  }
}

/**
 * Describe the complexity score of a measured commit.
 * @param c - Commit to summarize.
 * @param signed - Formatter for signed deltas.
 * @returns The starting score for a baseline, the change otherwise, or no line when unmeasured.
 */
function scoreLines(c: Commit, signed: (delta: number) => string): Line[] {
  const { complexity } = c
  if (!complexity) return []
  const score = c.baseline
    ? text('logBaselineScore', { score: number(complexity.after) })
    : text('logScoreDelta', { delta: signed(complexity.delta) })
  return [{ text: score, cls: 'mono' }]
}

/**
 * Count the review alerts of a commit.
 * @param c - Commit to summarize.
 * @returns One warning line, or none without alerts.
 */
function alertLines(c: Commit): Line[] {
  if (!c.findings.length) return []
  return [
    { text: text('logAlerts', { count: c.findings.length }), cls: 'warn' },
  ]
}

/**
 * Describe how much of a commit was measured and how its complexity moved.
 * @param c - Commit to describe.
 * @param signed - Formatter for signed deltas.
 * @returns One line for a measured commit, otherwise none.
 */
function complexityLines(c: Commit, signed: (delta: number) => string): Line[] {
  const { complexity } = c
  if (!complexity) return []
  const counts = {
    measured: number(complexity.measured),
    files: number(c.files.length),
  }
  const line = c.baseline
    ? text('logComplexityBaseline', {
        ...counts,
        score: number(complexity.after),
      })
    : text('logComplexityChange', {
        ...counts,
        change: transition(complexity, signed),
      })
  return [{ text: line }]
}

/**
 * Describe a commit's identity, review scope and complexity for its expanded row.
 * @param c - Commit to describe.
 * @param signed - Formatter for signed deltas.
 * @returns Detail lines in display order.
 */
export function detailLines(c: Commit, signed: (delta: number) => string) {
  const lines: Line[] = [
    ...complexityLines(c, signed),
    { text: c.id + ' · ' + c.subject },
    { text: c.feature + ' · ' + c.reviewed + ' · ' + c.summary },
  ]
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
