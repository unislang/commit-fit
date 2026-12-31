/** @file Lead with the first concern and expose supporting numbers in aligned, expandable rows. */
import type { Outcome } from '@commit-fit/reporting'
import { el } from './element.js'

const colors = {
  'Below norm': 'attention',
  'Trade-off': 'mixed',
  'Above norm': 'ahead',
  'In range': 'typical',
  'Insufficient data': 'unknown',
}
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
/** Units a trial metric already names, so its headline does not repeat them. */
const namedUnits = new Set(['calls', 'tokens'])
const unaccepted =
  'Neither variant passed. Investigate the failed checks before comparing costs.'

/**
 * Keep small nonzero readings visible instead of rounding them to zero.
 * @param value - Measured value.
 * @returns Digits with enough precision to stay nonzero.
 */
function digits(value: number) {
  const small = value !== 0 && Math.abs(value) < 0.01
  return small ? value.toPrecision(2) : format.format(value)
}

/**
 * Format counts and rates visibly including small nonzero readings.
 * @param value - Measured or missing value.
 * @param unit - Local measurement unit.
 * @returns A labeled value or an explicit gap.
 */
function number(value: number | null, unit: string) {
  if (value === null) return 'Unavailable'
  return digits(value) + (unit === '%' ? '' : ' ') + unit
}

/**
 * Describe the most actionable comparison, avoiding a verdict on insufficient data.
 * @param result - First available measure in review order.
 * @param trials - Whether the comparison uses a trial baseline instead of a historical median.
 * @param guard - Whether observed acceptance dropped between trial variants.
 * @returns A headline that names the metric and comparison values.
 */
function headline(
  result: Outcome | undefined,
  trials: boolean,
  guard: boolean,
) {
  if (guard) return 'Acceptance fell. Review failed attempts first.'
  if (!result) return 'More evidence needed for a comparison'
  return measuredHeadline(result, trials)
}

/**
 * Withhold any comparison headline when no attempt was accepted.
 * @param result - First available measure in review order.
 * @param trials - Whether the comparison uses a trial baseline.
 * @param guard - Whether observed acceptance dropped between trial variants.
 * @param noPasses - Whether attempts were made on both sides with no accepted result.
 * @returns The headline for the status region.
 */
function leadTitle(
  result: Outcome | undefined,
  trials: boolean,
  guard: boolean,
  noPasses: boolean,
) {
  return noPasses ? unaccepted : headline(result, trials, guard)
}

/**
 * Summarize a measured result against its trial baseline or historical median.
 * @param result - First available measure in review order.
 * @param trials - Whether the comparison uses a trial baseline.
 * @returns A headline that names the metric and comparison values.
 */
function measuredHeadline(result: Outcome, trials: boolean) {
  if (result.status === 'In range') return 'Measured changes are in range'
  return trials ? trialHeadline(result) : medianHeadline(result)
}

/**
 * Compare the latest reading with the prior median.
 * @param result - Measure outside its usual range.
 * @returns A statement naming both values.
 */
function medianHeadline(result: Outcome) {
  const { current, reference, name, unit } = result
  return (
    name +
    ' · ' +
    number(current, unit) +
    ' vs a prior median of ' +
    number(reference, unit)
  )
}

/**
 * Compare trial costs without repeating units already named in the metric.
 * @param result - Eligible trial comparison.
 * @returns A concise change statement for the trial.
 */
function trialHeadline(result: Outcome) {
  const { current, reference, name, unit } = result
  const verb =
    Number(current) > Number(reference) ? ' rose from ' : ' fell from '
  const suffix = namedUnits.has(unit) ? '' : unit
  return (
    name +
    verb +
    number(reference, suffix).trim() +
    ' to ' +
    number(current, suffix).trim()
  )
}

/**
 * Recognize a result that carries both ends of its historical middle half.
 * @param result - Outcome with optional thresholds.
 * @returns Whether both thresholds are present.
 */
function bounded(
  result: Outcome,
): result is Outcome & { low: number; high: number } {
  return result.low !== null && result.high !== null
}

/**
 * Shade the historical middle half when it spans a visible interval.
 * @param track - Plot area.
 * @param result - Outcome with optional thresholds.
 * @param start - Value at the left edge.
 * @param size - Percent of the track per unit.
 */
function band(
  track: HTMLElement,
  result: Outcome,
  start: number,
  size: number,
) {
  if (!bounded(result) || result.high <= result.low) return
  const area = el(track, 'span', undefined, 'outcome-band')
  area.style.left = String((result.low - start) * size) + '%'
  area.style.width = String((result.high - result.low) * size) + '%'
}

/**
 * Draw the bar, band and reference tick on a shared scale.
 * @param track - Plot area.
 * @param result - Outcome with optional thresholds.
 * @param current - Available current value.
 * @param reference - Available reference value.
 */
function marks(
  track: HTMLElement,
  result: Outcome,
  current: number,
  reference: number,
) {
  const start = Math.min(current, 0)
  const scale = Math.max(current, reference, result.high ?? 0) - start
  if (!scale) return
  const size = 100 / scale
  const bar = el(track, 'i')
  bar.style.width = String(Math.abs(current) * size) + '%'
  band(track, result, start, size)
  const mark = el(track, 'span', undefined, 'outcome-tick')
  mark.style.left = String((reference - start) * size) + '%'
}

/**
 * Draw a current value against a reference tick and optional historical middle half.
 * @param summary - Native disclosure control with text equivalents.
 * @param result - One outcome, with paired savings expressed relative to zero.
 */
function plot(summary: HTMLElement, result: Outcome) {
  const track = el(summary, 'span', undefined, 'outcome-track')
  track.setAttribute('aria-hidden', 'true')
  const { current, reference } = result
  if (current === null || reference === null) return
  marks(track, result, current, reference)
}

/**
 * Label each reading for screen readers and narrow displays.
 * @param summary - Comparison row.
 * @param label - Name of the value in this column.
 * @param text - Formatted reading.
 */
function reading(summary: HTMLElement, label: string, text: string) {
  const container = el(summary, 'span', undefined, 'outcome-value')
  el(container, 'span', label + ' ')
  el(container, 'b', text)
}

/**
 * Name the observations a result was measured over.
 * @param result - Current result.
 * @param trials - Whether the comparison is a replay.
 * @returns Plural population name.
 */
function population(result: Outcome, trials: boolean) {
  if (result.paired) return 'accepted pairs'
  return trials ? 'attempts in the smaller group' : 'prior values'
}

/**
 * Describe the historical middle half where a historical comparison has one.
 * @param result - Current result and its thresholds.
 * @param trials - Whether the comparison is a replay.
 * @returns At most one supporting statement.
 */
function middleHalf(result: Outcome, trials: boolean) {
  if (trials || !bounded(result)) return []
  const { low, high, unit } = result
  return ['Middle half ' + number(low, unit) + ' – ' + number(high, unit)]
}

/**
 * Explain the eligible population and the desired direction on request.
 * @param item - Metric disclosure.
 * @param result - Current result and its thresholds.
 * @param trials - Whether the comparison is a replay.
 */
function evidence(item: HTMLElement, result: Outcome, trials: boolean) {
  const { samples, minimum } = result
  const note = el(item, 'div', undefined, 'outcome-evidence')
  el(note, 'p', result.action)
  const group = population(result, trials)
  const support = [
    result.higherIsBetter ? 'Higher is better' : 'Lower is better',
    String(samples) + ' ' + group + ' (minimum ' + String(minimum) + ')',
    ...middleHalf(result, trials),
  ]
  el(note, 'small', support.join(' · '))
}

/**
 * Render a single comparison using the same column order for every measurement.
 * @param root - Comparison list.
 * @param result - Outcome and its reference.
 * @param trials - Whether the reference comes from an experiment.
 */
function row(root: HTMLElement, result: Outcome, trials: boolean) {
  const { current, reference, name, status, unit } = result
  const item = el(root, 'details', undefined, 'outcome-item ' + colors[status])
  const summary = el(item, 'summary')
  el(summary, 'b', name, 'outcome-label')
  const labels = headings(trials)
  reading(
    summary,
    labels[0],
    result.paired ? 'No change' : number(reference, unit),
  )
  reading(summary, labels[1], number(current, unit))
  plot(summary, result)
  el(summary, 'span', status, 'outcome-status')
  evidence(item, result, trials)
}

/**
 * Render comparisons in the given order.
 * @param root - Comparison list.
 * @param results - Outcomes to list.
 * @param trials - Whether the reference comes from an experiment.
 */
function rowsInto(root: HTMLElement, results: Outcome[], trials: boolean) {
  for (const result of results) row(root, result, trials)
}

/**
 * Name both sides of a comparison.
 * @param trials - Whether values refer to trial variants.
 * @returns Reference and current column names.
 */
function headings(trials: boolean) {
  return trials
    ? (['Baseline', 'Candidate'] as const)
    : (['Prior median', 'Latest'] as const)
}

/**
 * Order measures with enough evidence by how urgently they need review.
 * @param rows - Measures in domain order.
 * @returns A sorted copy without evidence gaps.
 */
function ranked(rows: Outcome[]) {
  const priority = Object.keys(colors)
  return rows
    .filter((r) => r.status !== 'Insufficient data')
    .sort((a, b) => priority.indexOf(a.status) - priority.indexOf(b.status))
}

/**
 * List ranked measures under shared column names, explaining the first concern.
 * @param root - Outcome region.
 * @param lead - Status region holding the headline.
 * @param ordered - Measures in review order.
 * @param trials - Whether these are task measurements.
 */
function ranking(
  root: HTMLElement,
  lead: HTMLElement,
  ordered: Outcome[],
  trials: boolean,
) {
  const first = ordered[0]
  if (!first) return
  if (first.status !== 'In range') el(lead, 'p', first.action)
  columns(root, trials)
  rowsInto(root, ordered, trials)
}

/**
 * Name the row columns once for sighted readers.
 * @param root - Outcome region.
 * @param trials - Whether these are task measurements.
 */
function columns(root: HTMLElement, trials: boolean) {
  const labels = el(root, 'div', undefined, 'outcome-columns')
  labels.setAttribute('aria-hidden', 'true')
  const names = ['Measure', ...headings(trials), 'Comparison', 'Result']
  for (const label of names) el(labels, 'span', label)
}

/**
 * Prioritize concerns, group unavailable readings separately and keep all figures reachable.
 * @param root - Outcome region.
 * @param rows - Measures in domain order.
 * @param trials - Whether these are task measurements.
 * @param guard - Whether a drop in acceptance prohibits claims of efficiency gains.
 * @param noPasses - Whether attempts were made on both sides with no accepted result.
 */
export function comparisons(
  root: HTMLElement,
  rows: Outcome[],
  trials: boolean,
  guard = false,
  noPasses = false,
) {
  const ordered = ranked(rows)
  const missing = rows.filter((r) => r.status === 'Insufficient data')
  const lead = el(root, 'div', undefined, 'outcome-lead')
  lead.setAttribute('role', 'status')
  el(lead, 'h3', leadTitle(ordered[0], trials, guard, noPasses))
  ranking(root, lead, ordered, trials)
  missingReadings(root, missing, trials)
}
/**
 * Keep evidence gaps available outside the ranked measures.
 * @param root - Parent comparison section.
 * @param missing - Readings below the evidence minimum.
 * @param trials - Whether trial headings apply.
 */
function missingReadings(
  root: HTMLElement,
  missing: Outcome[],
  trials: boolean,
) {
  if (!missing.length) return
  const hidden = el(root, 'details', undefined, 'outcome-missing')
  el(
    hidden,
    'summary',
    String(missing.length) +
      (missing.length === 1 ? ' measure needs' : ' measures need') +
      ' more evidence',
  )
  rowsInto(hidden, missing, trials)
}
