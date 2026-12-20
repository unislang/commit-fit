/** @file Count visible diffs and compare line additions in equal calendar windows. */
import type { Commit } from '@commit-fit/domain'
import { el } from './element.js'

const day = 86400000
/**
 * Format an inclusive UTC day range.
 * @param start - Inclusive UTC day index.
 * @param end - Inclusive UTC day index.
 * @returns Date or date interval.
 */
function interval(start: number, end: number) {
  const first = new Date(start * day).toISOString().slice(0, 10)
  return start === end
    ? first
    : first + ' – ' + new Date(end * day).toISOString().slice(0, 10)
}

/**
 * Read the chart slider's inclusive category indices, falling back to the initial window.
 * @param commits - Current chronologically ordered page.
 * @param zoom - ECharts data zoom model.
 * @returns Revisions currently included in the plotted range.
 */
export function plotted(commits: Commit[], zoom: unknown) {
  const first = Array.isArray(zoom) ? (zoom[0] as unknown) : zoom
  if (
    first &&
    typeof first === 'object' &&
    'startValue' in first &&
    'endValue' in first &&
    typeof first.startValue === 'number' &&
    typeof first.endValue === 'number'
  )
    return commits.slice(first.startValue, first.endValue + 1)
  return commits.slice(-55)
}

/**
 * Update the count strip and compare adjacent spans ending on the latest visible UTC day.
 * @param host - Live chart summary.
 * @param commits - Only the visible chart slice.
 */
export function diffSummary(host: HTMLElement, commits: readonly Commit[]) {
  host.replaceChildren()
  if (!commits.length) {
    el(
      host,
      'small',
      'No diffs available. Include commits with accessible file changes to see the timeline.',
      'empty-state',
    )
    return
  }
  const sums = new Map<number, number>()
  let added = 0,
    deleted = 0
  for (const c of commits) {
    added += c.added
    deleted += c.deleted
    const d = Math.floor(Date.parse(c.committedAt ?? c.date) / day)
    if (Number.isFinite(d)) sums.set(d, (sums.get(d) ?? 0) + c.added)
  }
  const net = added - deleted
  const totals = el(host, 'dl')
  for (const [label, value] of [
    ['Visible commits', commits.length.toLocaleString()],
    ['Added', '+' + added.toLocaleString()],
    ['Deleted', '−' + deleted.toLocaleString()],
    ['Net lines', (net > 0 ? '+' : '') + net.toLocaleString()],
  ] as const) {
    const cell = el(totals, 'div')
    el(cell, 'dt', label)
    el(cell, 'dd', value)
  }
  comparison(host, sums)
}
/**
 * Compare adjacent equal periods of up to thirty days.
 * @param host - Parent summary.
 * @param sums - Additions grouped by UTC day.
 */
function comparison(host: HTMLElement, sums: ReadonlyMap<number, number>) {
  const dates = [...sums.keys()]
  if (dates.length < 2) {
    el(
      host,
      'small',
      'Include commits from at least two dates to compare additions.',
    )
    return
  }
  const end = Math.max(...dates)
  const span = Math.min(30, Math.floor((end - Math.min(...dates) + 1) / 2))
  const split = end - span + 1
  let before = 0,
    after = 0
  for (const [d, value] of sums) {
    if (d >= split) after += value
    else if (d >= split - span) before += value
  }
  const diff = after - before
  const trend = el(host, 'div', undefined, 'added-trend')
  el(
    trend,
    'b',
    diff === 0
      ? 'Additions unchanged'
      : (diff > 0 ? '↑ ' : '↓ ') +
          Math.abs(diff).toLocaleString() +
          (diff > 0 ? ' more' : ' fewer') +
          ' lines added',
  )
  for (const [label, value] of [
    [interval(split - span, split - 1), before],
    [interval(split, end), after],
  ] as const) {
    const row = el(trend, 'div')
    el(row, 'span', label)
    const bar = el(row, 'span')
    el(bar, 'i').style.width =
      String((value * 100) / Math.max(1, before, after)) + '%'
    el(row, 'b', '+' + value.toLocaleString())
  }
  el(
    trend,
    'small',
    'Equal ' + String(span) + '-day windows · UTC · Visible commits only',
  )
}
