/** @file Derive and draw the before-and-after comparison for one historical review observation. */

import { findPattern } from '@commit-fit/domain'
import type { Reduction, ReviewItem } from '@commit-fit/reporting'
import { el } from './element.js'

type Evidence = ReviewItem | Reduction
type Pair = { before: number; after: number }
export type Comparison = {
  label: string
  before: number
  after: number
  later?: number
  threshold?: number
}
const complexityLabel = 'Cyclomatic complexity'

/**
 * Keep a measurement only when both sides of the change were observed.
 * @param before - Reading at the parent revision, when recorded.
 * @param after - Reading at the changed revision, when recorded.
 * @returns Both readings, or nothing when either side is missing.
 */
function pair(
  before: number | undefined,
  after: number | undefined,
): Pair | undefined {
  if (before === undefined || after === undefined) return undefined
  return { before, after }
}

/**
 * Read the two measurements attached to a finding's source location.
 * @param finding - Ranked finding with an optional measured location.
 * @returns Both readings, or nothing for an unlocated or partial measurement.
 */
function readings(finding: ReviewItem) {
  const location = finding.location
  return location ? pair(location.before, location.after) : undefined
}

/**
 * Include the later reading only when a subsequent reduction is linked.
 * @param finding - Complexity finding with an optional later revision.
 * @returns The later score as an optional comparison field.
 */
function laterReading(finding: ReviewItem) {
  return finding.later ? { later: finding.later.after } : {}
}

/**
 * Compare a non-complexity finding in the unit of its recognised pattern.
 * @param rule - Finding rule name.
 * @param scores - Measurements before and after the change.
 * @returns A comparison without a threshold, or nothing for an unknown rule.
 */
function metricComparison(rule: string, scores: Pair): Comparison | undefined {
  const metric = findPattern(rule)?.metric
  return metric ? { label: metric, ...scores } : undefined
}

/**
 * Derive the comparison for a ranked finding with complete measurements.
 * @param finding - Ranked finding.
 * @param threshold - Inclusive threshold for function complexity only.
 * @returns A chart comparison, or no chart when measurement data is unavailable.
 */
function findingComparison(
  finding: ReviewItem,
  threshold: number,
): Comparison | undefined {
  const scores = readings(finding)
  if (!scores) return undefined
  return finding.rule === 'Complexity increase'
    ? {
        label: complexityLabel,
        threshold,
        ...scores,
        ...laterReading(finding),
      }
    : metricComparison(finding.rule, scores)
}

/**
 * Derive the metric only when both numeric observations are available.
 * @param entry - A ranked finding or a measured reduction.
 * @param threshold - Inclusive threshold for function complexity only.
 * @returns A chart comparison, or no chart when measurement data is unavailable.
 */
export function comparison(
  entry: Evidence,
  threshold: number,
): Comparison | undefined {
  if ('priority' in entry) return findingComparison(entry, threshold)
  return {
    label: complexityLabel,
    threshold,
    before: entry.before,
    after: entry.after,
  }
}

/**
 * Compare one score to the policy in words, including the exact threshold boundary.
 * @param value - Measured function score at the indicated revision.
 * @param threshold - Inclusive review threshold for this report.
 * @returns Distance above or below the threshold, or equality.
 */
function distance(value: number, threshold: number) {
  if (value === threshold) return 'At the review threshold'
  const amount = Math.abs(value - threshold)
  const unit = amount === 1 ? ' point ' : ' points '
  return String(amount) + unit + side(value, threshold) + ' threshold'
}

/**
 * Name the side of the threshold on which a differing score falls.
 * @param value - Measured function score.
 * @param threshold - Inclusive review threshold.
 * @returns The word for a higher or lower score.
 */
function side(value: number, threshold: number) {
  return value > threshold ? 'above' : 'below'
}

/**
 * Format a change with a visible positive sign, leaving zero neutral.
 * @param value - Signed difference.
 * @returns Plain numeric label.
 */
export function signed(value: number) {
  return (value > 0 ? '+' : '') + String(value)
}

/**
 * Find the shared upper limit for every bar and the reference line.
 * @param values - Measurements and optional threshold in a common unit.
 * @returns The largest reading, never below one.
 */
function chartScale(values: Comparison) {
  const { before, after, later, threshold } = values
  return Math.max(1, before, after, later ?? 0, threshold ?? 0)
}

/**
 * Label the review threshold and position its reference line.
 * @param figure - Comparison container carrying the limit position.
 * @param caption - Chart caption.
 * @param values - Comparison with an optional threshold.
 * @param scale - Shared upper limit.
 */
function marker(
  figure: HTMLElement,
  caption: HTMLElement,
  values: Comparison,
  scale: number,
) {
  const threshold = values.threshold
  if (threshold === undefined) return
  el(caption, 'span', 'Review ≥ ' + String(threshold), 'review-marker')
  figure.style.setProperty('--limit', String((threshold / scale) * 100) + '%')
}

/**
 * List the readings in chronological order.
 * @param values - Original, changed and optionally later measurements.
 * @returns Labelled scores for each bar.
 */
function scores(values: Comparison) {
  const list: [string, number][] = [
    ['Before', values.before],
    ['After', values.after],
  ]
  if (values.later !== undefined) list.push(['Later', values.later])
  return list
}

/**
 * Describe the most recent score relative to the review threshold.
 * @param values - Measurements including an optional later reading.
 * @param threshold - Inclusive review threshold.
 * @returns Threshold distance, prefixed when it describes a later revision.
 */
function thresholdNote(values: Comparison, threshold: number) {
  const { after, later } = values
  const prefix = later === undefined ? '' : 'Later · '
  return prefix + distance(later ?? after, threshold)
}

/**
 * Summarise the comparison in words beneath the bars.
 * @param values - Measurements and optional threshold.
 * @returns Threshold distance, or the plain change for other units.
 */
function note(values: Comparison) {
  const { before, after, threshold } = values
  return threshold === undefined
    ? 'Change ' + signed(after - before)
    : thresholdNote(values, threshold)
}

/**
 * Decide whether a score improved on either earlier reading.
 * @param values - Reference readings.
 * @param value - Score being drawn.
 * @returns Whether the score is lower than the before or after reading.
 */
function improved(values: Comparison, value: number) {
  return value < values.after || value < values.before
}

/**
 * Classify a score against the threshold and the earlier readings.
 * @param values - Reference readings.
 * @param value - Score being drawn.
 * @param threshold - Inclusive review threshold.
 * @returns The bar class, or an empty name for a neutral bar.
 */
function thresholdClass(values: Comparison, value: number, threshold: number) {
  if (value >= threshold) return 'above'
  return improved(values, value) ? 'below' : ''
}

/**
 * Choose the emphasis for one bar, leaving the first reading and other units neutral.
 * @param values - Reference readings and review threshold.
 * @param index - Position in chronological order.
 * @param value - Score being drawn.
 * @returns The bar class, or an empty name for a neutral bar.
 */
function markClass(values: Comparison, index: number, value: number) {
  const threshold = values.threshold
  if (index === 0 || threshold === undefined) return ''
  return thresholdClass(values, value, threshold)
}

/**
 * Draw one comparison value against the common scale and policy.
 * @param figure - Comparison container.
 * @param values - Reference readings and review threshold.
 * @param scale - Shared upper limit.
 * @param index - Position in chronological order.
 * @param reading - Ordered pair of label and observed score.
 */
function scoreBar(
  figure: HTMLElement,
  values: Comparison,
  scale: number,
  index: number,
  reading: readonly [string, number],
) {
  const [name, value] = reading
  const row = el(figure, 'div', undefined, 'review-bar')
  el(row, 'span', name)
  const track = el(row, 'span', undefined, 'review-track')
  track.setAttribute('aria-hidden', 'true')
  const mark = el(track, 'span')
  mark.style.width = String((value / scale) * 100) + '%'
  const emphasis = markClass(values, index, value)
  if (emphasis) mark.className = emphasis
  el(row, 'b', value)
}

/**
 * Show a zero-based comparison with an aligned reference line on each complexity bar.
 * @param parent - Container for the comparison.
 * @param values - Original, changed and optionally later measurements in a common unit.
 */
export function bars(parent: HTMLElement, values: Comparison) {
  const scale = chartScale(values)
  const figure = el(parent, 'figure', undefined, 'review-chart')
  const caption = el(figure, 'figcaption')
  el(caption, 'b', values.label)
  marker(figure, caption, values, scale)
  for (const [index, reading] of scores(values).entries())
    scoreBar(figure, values, scale, index, reading)
  el(figure, 'small', note(values), 'review-distance')
}
