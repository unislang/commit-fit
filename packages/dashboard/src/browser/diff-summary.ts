/** @file Count visible diffs and compare line additions in equal calendar windows. */
import type { Commit } from '@commit-fit/domain'
import { el } from './element.js'

type Zoom = { start: number | undefined; end: number | undefined }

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
 * Read a numeric field of an untyped chart model.
 * @param model - Data zoom model.
 * @param key - Field name.
 * @returns The number, or nothing when the field is absent or not numeric.
 */
function bound(model: object, key: string) {
  const value: unknown = Reflect.get(model, key)
  return typeof value === 'number' ? value : undefined
}

/**
 * Read the inclusive category indices of a data zoom model.
 * @param model - First ECharts data zoom model, if any.
 * @returns Both indices, each missing when the model does not supply a number.
 */
function zoomWindow(model: unknown): Zoom {
  if (!model || typeof model !== 'object')
    return { start: undefined, end: undefined }
  return { start: bound(model, 'startValue'), end: bound(model, 'endValue') }
}

/**
 * Read the chart slider's inclusive category indices, falling back to the initial window.
 * @param commits - Current chronologically ordered page.
 * @param zoom - ECharts data zoom model.
 * @returns Revisions currently included in the plotted range.
 */
export function plotted(commits: Commit[], zoom: unknown) {
  const [first] = [zoom].flat()
  const { start, end } = zoomWindow(first)
  if (start === undefined || end === undefined) return commits.slice(-55)
  return commits.slice(start, end + 1)
}

/**
 * Locate a commit on the UTC calendar.
 * @param c - Commit with a committer or author date.
 * @returns UTC day index, or NaN for an unreadable date.
 */
function utcDay(c: Commit) {
  return Math.floor(Date.parse(c.committedAt ?? c.date) / day)
}

/**
 * Add a commit's additions to its UTC day, skipping unreadable dates.
 * @param sums - Additions grouped by UTC day.
 * @param c - Commit to count.
 */
function addDay(sums: Map<number, number>, c: Commit) {
  const d = utcDay(c)
  if (Number.isFinite(d)) sums.set(d, (sums.get(d) ?? 0) + c.added)
}

/**
 * Format a line balance with an explicit plus sign for growth.
 * @param net - Added minus deleted lines.
 * @returns Localized number, prefixed when positive.
 */
function signed(net: number) {
  return (net > 0 ? '+' : '') + net.toLocaleString()
}

/**
 * Total added and deleted lines and group additions by UTC day.
 * @param commits - Only the visible chart slice.
 * @returns Line totals and additions for each readable day.
 */
function tally(commits: readonly Commit[]) {
  const sums = new Map<number, number>()
  let added = 0,
    deleted = 0
  for (const c of commits) {
    added += c.added
    deleted += c.deleted
    addDay(sums, c)
  }
  return { sums, added, deleted }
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
  const { sums, added, deleted } = tally(commits)
  const totals = el(host, 'dl')
  for (const [label, value] of [
    ['Visible commits', commits.length.toLocaleString()],
    ['Added', '+' + added.toLocaleString()],
    ['Deleted', '−' + deleted.toLocaleString()],
    ['Net lines', signed(added - deleted)],
  ] as const) {
    const cell = el(totals, 'div')
    el(cell, 'dt', label)
    el(cell, 'dd', value)
  }
  comparison(host, sums)
}

/**
 * Sum the additions of a half-open range of days.
 * @param sums - Additions grouped by UTC day.
 * @param from - First day included.
 * @param to - First day excluded.
 * @returns Added lines within the range.
 */
function additions(
  sums: ReadonlyMap<number, number>,
  from: number,
  to: number,
) {
  return [...sums]
    .filter(([d]) => d >= from && d < to)
    .reduce((total, [, value]) => total + value, 0)
}

/**
 * Word the change in additions between two windows.
 * @param diff - Later additions minus earlier additions.
 * @returns Direction and size of the change, or that nothing changed.
 */
function headline(diff: number) {
  if (diff === 0) return 'Additions unchanged'
  const [arrow, direction] = diff > 0 ? ['↑ ', ' more'] : ['↓ ', ' fewer']
  return arrow + Math.abs(diff).toLocaleString() + direction + ' lines added'
}

/**
 * Add one window as a labeled proportional bar.
 * @param trend - Comparison region.
 * @param label - Date interval of the window.
 * @param value - Lines added in the window.
 * @param max - Largest window total, at least one.
 */
function windowBar(
  trend: HTMLElement,
  label: string,
  value: number,
  max: number,
) {
  const row = el(trend, 'div')
  el(row, 'span', label)
  const bar = el(row, 'span')
  el(bar, 'i').style.width = String((value * 100) / max) + '%'
  el(row, 'b', '+' + value.toLocaleString())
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
  const before = additions(sums, split - span, split)
  const after = additions(sums, split, Infinity)
  const max = Math.max(1, before, after)
  const trend = el(host, 'div', undefined, 'added-trend')
  el(trend, 'b', headline(after - before))
  windowBar(trend, interval(split - span, split - 1), before, max)
  windowBar(trend, interval(split, end), after, max)
  el(
    trend,
    'small',
    'Equal ' + String(span) + '-day windows · UTC · Visible commits only',
  )
}
