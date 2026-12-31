/** @file Compare headline health signals across two equal, adjacent windows with a compact trend. */

import type { Commit } from '@commit-fit/domain'
import { ordered, type Precision } from './codebase.js'
import { changesSource, isCorrective, lacksTests } from './concern-measures.js'

export type VitalKey =
  'complexity' | 'flagged' | 'corrective' | 'untested' | 'size'
export const vitalKeys = [
  'complexity',
  'flagged',
  'corrective',
  'untested',
  'size',
] as const satisfies readonly VitalKey[]

/** One signal in the current window, the window before it and its history. */
export interface Vital {
  key: VitalKey
  current: number | null
  previous: number | null
  series: number[]
  commits: string[]
}

/** Signals for a selection together with the compared UTC day windows. */
export interface Vitals {
  days: number
  from: string
  to: string
  items: Vital[]
}

const day = 86400000

type Measure = {
  /** Reduce a window to one value, or null when nothing was measured. */
  value: (rows: readonly Commit[]) => number | null
  /** Pick the revisions that explain the value. */
  evidence: (commit: Commit) => boolean
  /** Whether the trend accumulates across periods. */
  running?: boolean
}

/**
 * Express matching revisions as a percentage of a window.
 * @param rows - Revisions in the window.
 * @param match - Predicate for an affected revision.
 * @returns Percentage, or null for an empty window.
 */
function share(rows: readonly Commit[], match: (commit: Commit) => boolean) {
  return rows.length ? (100 * rows.filter(match).length) / rows.length : null
}

/**
 * Find the middle changed-line count of a window.
 * @param rows - Revisions in the window.
 * @returns Median lines added plus deleted, or null for an empty window.
 */
function median(rows: readonly Commit[]) {
  const sizes = rows.map((c) => c.added + c.deleted).sort((a, b) => a - b)
  const middle = sizes.slice(
    Math.floor((sizes.length - 1) / 2),
    Math.floor(sizes.length / 2) + 1,
  )
  return middle.length
    ? middle.reduce((sum, size) => sum + size, 0) / middle.length
    : null
}

/**
 * Sum measured complexity movement, leaving inventory baselines out.
 * @param rows - Revisions in the window.
 * @returns Net change, or null when no revision was compared.
 */
function netComplexity(rows: readonly Commit[]) {
  const deltas = rows
    .filter((c) => !c.baseline)
    .flatMap((c) => (c.complexity ? [c.complexity.delta] : []))
  return deltas.length ? deltas.reduce((sum, delta) => sum + delta, 0) : null
}

/**
 * Read a revision's measured complexity change.
 * @param commit - Revision to inspect.
 * @returns The net change, or zero when nothing was measured.
 */
const deltaOf = (commit: Commit) => commit.complexity?.delta ?? 0

/**
 * Decide whether a revision added measured complexity.
 * @param commit - Revision to inspect.
 * @returns True for a non-baseline revision with a positive change.
 */
const grew = (commit: Commit) => !commit.baseline && deltaOf(commit) > 0

/**
 * Decide whether a revision carries at least one finding.
 * @param commit - Revision to inspect.
 * @returns True when a finding was recorded.
 */
const flagged = (commit: Commit) => commit.findings.length > 0

/**
 * Express flagged revisions as a share of a window.
 * @param rows - Revisions in the window.
 * @returns Percentage, or null for an empty window.
 */
const flaggedShare = (rows: readonly Commit[]) => share(rows, flagged)

/**
 * Express corrective revisions as a share of a window.
 * @param rows - Revisions in the window.
 * @returns Percentage, or null for an empty window.
 */
const correctiveShare = (rows: readonly Commit[]) => share(rows, isCorrective)

/**
 * Express source changes that arrived without a test change as a share of all source changes.
 * @param rows - Revisions in the window.
 * @returns Percentage, or null when no revision changed source.
 */
const untestedShare = (rows: readonly Commit[]) =>
  share(rows.filter(changesSource), lacksTests)

/**
 * Count every revision as evidence for a window-wide measure.
 * @returns Always true.
 */
const every = () => true

const measures: Record<VitalKey, Measure> = {
  complexity: { value: netComplexity, evidence: grew, running: true },
  flagged: { value: flaggedShare, evidence: flagged },
  corrective: { value: correctiveShare, evidence: isCorrective },
  untested: { value: untestedShare, evidence: lacksTests },
  size: { value: median, evidence: every },
}

/**
 * Keep dated, non-merge revisions with their UTC day index, oldest first.
 * @param commits - Selected revisions in any order.
 * @returns Revisions paired with a day number.
 */
function dated(commits: readonly Commit[]) {
  return ordered(commits).map((row) => ({
    commit: row.commit,
    at: Math.floor(row.at / day),
  }))
}

/**
 * Group dated revisions by calendar period, oldest first.
 * @param rows - Dated revisions, oldest first.
 * @param precision - UTC date prefix length for each period.
 * @returns One list of revisions per period.
 */
function grouped(rows: ReturnType<typeof dated>, precision: Precision) {
  const periods = new Map<string, Commit[]>()
  for (const { commit, at } of rows) {
    const key = new Date(at * day).toISOString().slice(0, precision)
    const group = periods.get(key) ?? []
    group.push(commit)
    periods.set(key, group)
  }
  return [...periods.values()]
}

/**
 * Accumulate observations into a running balance.
 * @param values - Chronological observations.
 * @returns The balance after each observation.
 */
function runningTotal(values: readonly number[]) {
  let balance = 0
  return values.map((value) => (balance += value))
}

/**
 * Trace one measure across calendar periods, skipping periods without evidence.
 * @param rows - Dated revisions, oldest first.
 * @param measure - Signal definition.
 * @param precision - UTC date prefix length for each point.
 * @returns Up to the 30 most recent observations.
 */
function trend(
  rows: ReturnType<typeof dated>,
  measure: Measure,
  precision: Precision,
) {
  const values = grouped(rows, precision)
    .map(measure.value)
    .filter((value) => value !== null)
  return (measure.running ? runningTotal(values) : values).slice(-30)
}

/** The newest commit day and the length of each compared window. */
interface Frame {
  end: number
  days: number
}

/**
 * Size the compared windows from the span of the selection.
 * @param rows - Dated revisions, oldest first.
 * @returns The newest day and a window of half the span, between 1 and 30 days.
 */
function frameOf(rows: ReturnType<typeof dated>): Frame {
  const at = rows.map((row) => row.at)
  const end = at.at(-1) ?? 0
  const span = end - (at[0] ?? end) + 1
  return { end, days: Math.min(30, Math.max(1, Math.floor(span / 2))) }
}

/**
 * Select revisions in a window counted back from the newest day.
 * @param rows - Dated revisions, oldest first.
 * @param frame - Newest day and window length.
 * @param back - Number of whole windows before the current one.
 * @returns Revisions inside that window.
 */
function windowOf(rows: ReturnType<typeof dated>, frame: Frame, back: number) {
  const close = frame.end - back * frame.days
  return rows
    .filter((row) => row.at > close - frame.days && row.at <= close)
    .map((row) => row.commit)
}

/**
 * Format a day index as a UTC calendar date.
 * @param at - Day number.
 * @returns ISO date.
 */
const iso = (at: number) => new Date(at * day).toISOString().slice(0, 10)

/**
 * Compare one signal across the two windows and trace its history.
 * @param key - Signal identifier.
 * @param rows - Dated revisions, oldest first.
 * @param frame - Newest day and window length.
 * @param precision - UTC date prefix length used for the trend points.
 * @returns The compared signal with the revisions behind its current value.
 */
function compare(
  key: VitalKey,
  rows: ReturnType<typeof dated>,
  frame: Frame,
  precision: Precision,
): Vital {
  const measure = measures[key]
  const current = windowOf(rows, frame, 0)
  return {
    key,
    current: measure.value(current),
    previous: measure.value(windowOf(rows, frame, 1)),
    series: trend(rows, measure, precision),
    commits: current.filter(measure.evidence).map((commit) => commit.id),
  }
}

/**
 * Compare the latest window with the equal window before it for each headline signal.
 * @param commits - Selected revisions in any order.
 * @param precision - UTC date prefix length used for the trend points.
 * @returns Window bounds and one comparison per signal.
 */
export function vitals(
  commits: readonly Commit[],
  precision: Precision,
): Vitals {
  const rows = dated(commits)
  const frame = frameOf(rows)
  const { end, days } = frame
  const bounds = rows.length
    ? { from: iso(end - days + 1), to: iso(end) }
    : { from: '', to: '' }
  return {
    days,
    ...bounds,
    items: vitalKeys.map((key) => compare(key, rows, frame, precision)),
  }
}
