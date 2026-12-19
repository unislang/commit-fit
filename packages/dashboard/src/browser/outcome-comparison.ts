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

/**
 * Format counts and rates visibly including small nonzero readings.
 * @param value - Measured or missing value.
 * @param unit - Local measurement unit.
 * @returns A labeled value or an explicit gap.
 */
function number(value: number | null, unit: string) {
  if (value === null) return 'Unavailable'
  const digits =
    value && Math.abs(value) < 0.01
      ? value.toPrecision(2)
      : format.format(value)
  return digits + (unit === '%' ? '' : ' ') + unit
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
  if (result.status === 'In range') return 'Measured changes are in range'
  const { current, reference, name, unit } = result
  if (!trials)
    return (
      name +
      ' · ' +
      number(current, unit) +
      ' vs a prior median of ' +
      number(reference, unit)
    )
  return trialHeadline(result)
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
  const suffix = unit === 'calls' || unit === 'tokens' ? '' : unit
  return (
    name +
    verb +
    number(reference, suffix).trim() +
    ' to ' +
    number(current, suffix).trim()
  )
}

/**
 * Draw a current value against a reference tick and optional historical middle half.
 * @param summary - Native disclosure control with text equivalents.
 * @param result - One outcome, with paired savings expressed relative to zero.
 */
function plot(summary: HTMLElement, result: Outcome) {
  const track = el(summary, 'span', undefined, 'outcome-track')
  track.setAttribute('aria-hidden', 'true')
  const { current, reference, low, high } = result
  if (current === null || reference === null) return
  const start = Math.min(current, 0)
  const scale = Math.max(current, reference, high ?? 0) - start
  if (!scale) return
  const size = 100 / scale
  const bar = el(track, 'i')
  bar.style.width = String(Math.abs(current) * size) + '%'
  if (low !== null && high !== null && high > low) {
    const band = el(track, 'span', undefined, 'outcome-band')
    band.style.left = String((low - start) * size) + '%'
    band.style.width = String((high - low) * size) + '%'
  }
  const mark = el(track, 'span', undefined, 'outcome-tick')
  mark.style.left = String((reference - start) * size) + '%'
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
 * Explain the eligible population and the desired direction on request.
 * @param item - Metric disclosure.
 * @param result - Current result and its thresholds.
 * @param trials - Whether the comparison is a replay.
 */
function evidence(item: HTMLElement, result: Outcome, trials: boolean) {
  const { low, high, unit, samples, minimum } = result
  const note = el(item, 'div', undefined, 'outcome-evidence')
  el(note, 'p', result.action)
  const population = result.paired
    ? 'accepted pairs'
    : trials
      ? 'attempts in the smaller group'
      : 'prior values'
  const support = [
    result.higherIsBetter ? 'Higher is better' : 'Lower is better',
    String(samples) + ' ' + population + ' (minimum ' + String(minimum) + ')',
  ]
  if (!trials && low !== null && high !== null)
    support.push(
      'Middle half ' + number(low, unit) + ' – ' + number(high, unit),
    )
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
  const priority = Object.keys(colors)
  const ordered = rows
    .filter((r) => r.status !== 'Insufficient data')
    .sort((a, b) => priority.indexOf(a.status) - priority.indexOf(b.status))
  const missing = rows.filter((r) => r.status === 'Insufficient data')
  const first = ordered[0]
  const lead = el(root, 'div', undefined, 'outcome-lead')
  lead.setAttribute('role', 'status')
  el(
    lead,
    'h3',
    noPasses
      ? 'Neither variant passed. Investigate the failed checks before comparing costs.'
      : headline(first, trials, guard),
  )
  if (first) {
    if (first.status !== 'In range') el(lead, 'p', first.action)
    const labels = el(root, 'div', undefined, 'outcome-columns')
    labels.setAttribute('aria-hidden', 'true')
    for (const label of [
      'Measure',
      ...headings(trials),
      'Comparison',
      'Result',
    ])
      el(labels, 'span', label)
    for (const result of ordered) row(root, result, trials)
  }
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
  if (missing.length) {
    const hidden = el(root, 'details', undefined, 'outcome-missing')
    el(
      hidden,
      'summary',
      String(missing.length) +
        (missing.length === 1 ? ' measure needs' : ' measures need') +
        ' more evidence',
    )
    for (const result of missing) row(hidden, result, trials)
  }
}
