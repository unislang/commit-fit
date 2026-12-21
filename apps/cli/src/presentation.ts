/** @file Compose terminal summaries from reusable fields without performing I/O. */
import { clean } from '@commit-fit/analysis'

type Field = string | number

/**
 * Pair a count with an English noun, accepting irregular plurals explicitly.
 * @param value - Number of observed items.
 * @param label - Singular noun or noun phrase.
 * @param plural - Plural noun, defaulting to a regular s ending.
 * @returns A single labeled value.
 */
export function count(value: number, label: string, plural = `${label}s`) {
  return [value, value === 1 ? label : plural].join(' ')
}

/**
 * Keep both counts visible even when the denominator is zero.
 * @param part - Observed or completed count.
 * @param total - Population in scope.
 * @returns A compact fraction.
 */
export function ratio(part: number, total: number) {
  return [part, total].join('/')
}

/**
 * Express an observed rate without treating missing evidence as a zero rate.
 * @param hits - Observations matching the measure.
 * @param eligible - All observations eligible for comparison.
 * @returns The fraction and percentage, or an explicit empty state.
 */
export function rate(hits: number, eligible: number) {
  if (!eligible) return 'No observations'
  return `${ratio(hits, eligible)} (${((100 * hits) / eligible).toFixed(1)}%)`
}

/**
 * Group repeated labels in first-seen order, retaining only one counter per label.
 * @param items - Records whose labels may repeat within a result.
 * @param label - Select the displayed name of a record.
 * @returns A compact list with counts for repeated labels.
 */
export function tally<T>(items: readonly T[], label: (item: T) => string) {
  const totals = new Map<string, number>()
  for (const item of items) {
    const name = label(item)
    totals.set(name, (totals.get(name) ?? 0) + 1)
  }
  return Array.from(totals, ([name, total]) =>
    total === 1 ? name : `${name} ×${total.toString()}`,
  ).join(', ')
}

/**
 * Show the direction of a path, title edit or metric change.
 * @param before - Starting value.
 * @param after - Resulting value.
 * @returns An ordered pair separated by an arrow.
 */
export function transition(before: Field, after: Field) {
  return [before, after].join(' → ')
}

/**
 * Present related fields as one readable, terminal-safe line.
 * @param fields - Labels and values in display order.
 * @returns A summary row without embedded line breaks or control characters.
 */
export function row(...fields: readonly Field[]) {
  return clean(fields.join(' · '))
}

/**
 * Group adjacent fields such as a commit ID and its title into one safe line.
 * @param fields - Values to present together.
 * @returns A single text field with normalized spacing.
 */
export function words(...fields: readonly Field[]) {
  return clean(fields.join(' '))
}

/**
 * Combine already formatted lines while preserving indentation in diagrams.
 * @param rows - Output in reading order.
 * @returns Multiline content without an added trailing newline.
 */
export function lines(rows: readonly string[]) {
  return rows.join('\n')
}
