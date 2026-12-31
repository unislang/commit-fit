/** @file Present a single historical observation with a local comparison scale and an explicit review action. */

import type { Commit } from '@commit-fit/domain'
import type { Reduction, ReviewItem } from '@commit-fit/reporting'
import { el } from './element.js'
import { findingAdvice, reductionAdvice } from './review-advice.js'
import { bars, comparison, type Comparison } from './review-chart.js'

type Evidence = ReviewItem | Reduction
type Named = { symbol?: string | undefined }

/**
 * Add an actionable source link, preserving the full identifier for navigation.
 * @param node - Commit navigation container.
 * @param label - Revision relationship.
 * @param id - Full Git object ID.
 * @param open - Drill-down action for the selected revision.
 */
function link(
  node: HTMLElement,
  label: string,
  id: string,
  open: (id: string) => void,
) {
  const button = el(node, 'button', label + ' ' + id.slice(0, 9), 'link')
  button.onclick = () => {
    open(id)
  }
}

/**
 * Read the affected symbol from a location that may be absent.
 * @param location - Source location, when the evidence has one.
 * @returns Symbol name, when recorded.
 */
function symbolOf(location: Named | undefined) {
  return location?.symbol
}

/**
 * Prefer the affected symbol and fall back to the revision title.
 * @param location - Source location, when the evidence has one.
 * @param commit - Associated report revision.
 * @returns Heading text, when either name is available.
 */
function sourceName(location: Named | undefined, commit: Commit | undefined) {
  return symbolOf(location) || commit?.title
}

/**
 * Find where the evidence applies: a finding's location or the reduction itself.
 * @param entry - Finding or reduction.
 * @returns Source location, when the evidence has one.
 */
function place(entry: Evidence) {
  return 'priority' in entry ? entry.location : entry
}

/**
 * Show the source path with its line number when one was recorded.
 * @param parent - Source column for the row.
 * @param entry - Finding or reduction.
 */
function sourcePath(parent: HTMLElement, entry: Evidence) {
  const location = place(entry)
  if (!location) return
  const suffix = 'line' in location ? ' · Line ' + String(location.line) : ''
  el(parent, 'div', location.path + suffix, 'review-path')
}

/**
 * Show the signal, affected symbol, source path and navigation in one column.
 * @param parent - Source column for the row.
 * @param entry - Finding or reduction.
 * @param commit - Associated report revision.
 * @param threshold - Inclusive threshold for interpreting reductions.
 * @param open - Action for opening the matching change log record.
 */
function source(
  parent: HTMLElement,
  entry: Evidence,
  commit: Commit | undefined,
  threshold: number,
  open: (id: string) => void,
) {
  sourceBadge(parent, entry, threshold)
  const name = sourceName(place(entry), commit)
  if (name) el(parent, 'h3', name)
  sourcePath(parent, entry)
  sourceLinks(parent, entry, open)
}

/**
 * Decide whether a reduction still warrants caution in its function or file.
 * @param entry - Function reduction at a specific revision.
 * @param threshold - Inclusive function complexity review threshold.
 * @returns Whether the function remains at the threshold or the file grew.
 */
function cautious(entry: Reduction, threshold: number) {
  return entry.after >= threshold || entry.fileDelta > 0
}

/**
 * Select the left bar independently of the function score badge.
 * @param entry - Ranked finding or function reduction at a specific revision.
 * @param threshold - Inclusive function complexity review threshold.
 * @returns The finding priority or the combined function and file signal.
 */
function rowSignal(entry: Evidence, threshold: number) {
  if ('priority' in entry) return entry.priority
  return cautious(entry, threshold) ? 'Caution' : 'Improved'
}

/**
 * Explain an unmeasured finding in words, flagging text-only matches.
 * @param parent - Visual column for the row.
 * @param finding - Ranked finding without a chart.
 */
function rationale(parent: HTMLElement, finding: ReviewItem) {
  el(parent, 'b', 'Why it matters')
  el(parent, 'p', finding.reason)
  if (finding.location?.basis === 'pattern')
    el(parent, 'small', 'Text match only · verify the source')
}

/**
 * Fill the visual column with a chart, a written rationale or nothing.
 * @param parent - Visual column for the row.
 * @param entry - Full finding or complexity reduction.
 * @param chart - Measured comparison, when available.
 */
function visual(
  parent: HTMLElement,
  entry: Evidence,
  chart: Comparison | undefined,
) {
  if (chart) {
    bars(parent, chart)
    return
  }
  if ('priority' in entry) rationale(parent, entry)
}

/**
 * Render one review row with a visual comparison and keyboard-accessible revision links.
 * @param list - Current page of evidence.
 * @param entry - Full finding or complexity reduction.
 * @param commit - Associated revision, when present.
 * @param threshold - Configured score at which a function needs attention.
 * @param open - Handler for inspecting a commit.
 */
export function reviewEvidence(
  list: HTMLOListElement,
  entry: Evidence,
  commit: Commit | undefined,
  threshold: number,
  open: (id: string) => void,
) {
  const li = el(list, 'li', undefined, 'tone-' + rowSignal(entry, threshold))
  source(el(li, 'div'), entry, commit, threshold, open)
  const chart = comparison(entry, threshold)
  visual(el(li, 'div'), entry, chart)
  const guidance = el(li, 'div', undefined, 'review-action')
  if ('priority' in entry) findingAdvice(guidance, entry, Boolean(chart))
  else reductionAdvice(guidance, entry, threshold)
}

/**
 * Word how far a function score dropped.
 * @param delta - Negative change in the function score.
 * @returns Points lower, in singular or plural form.
 */
function lowered(delta: number) {
  return String(-delta) + (delta === -1 ? ' point lower' : ' points lower')
}

/**
 * Choose the status and rule labels for the source badge.
 * @param entry - Evidence being examined.
 * @param threshold - Review threshold.
 * @returns Status label followed by rule label.
 */
function badgeLabels(entry: Evidence, threshold: number) {
  if ('priority' in entry) return [entry.priority, entry.rule] as const
  const status =
    entry.after >= threshold ? 'Still needs review' : 'Below threshold'
  return [status, lowered(entry.delta)] as const
}

/**
 * Label a reduction independently of the priority on a historical finding.
 * @param parent - Source heading.
 * @param entry - Evidence being examined.
 * @param threshold - Review threshold.
 */
function sourceBadge(parent: HTMLElement, entry: Evidence, threshold: number) {
  const [status, rule] = badgeLabels(entry, threshold)
  const badge = el(parent, 'div', undefined, 'review-source')
  el(badge, 'span', status, 'review-badge')
  el(badge, 'span', rule, 'review-rule')
}

/**
 * Count repeated matches of the same finding below its links.
 * @param parent - Source column.
 * @param entry - Evidence that may repeat across revisions.
 */
function occurrences(parent: HTMLElement, entry: Evidence) {
  if ('priority' in entry && entry.occurrences > 1)
    el(parent, 'small', String(entry.occurrences) + ' matching revisions')
}

/**
 * Offer direct navigation to all linked revisions for this observation.
 * @param parent - Source column.
 * @param entry - Current and related revisions.
 * @param open - Revision navigation callback.
 */
function sourceLinks(
  parent: HTMLElement,
  entry: Evidence,
  open: (id: string) => void,
) {
  const links = el(parent, 'div', undefined, 'review-links')
  link(links, 'Open', entry.id, open)
  if ('previous' in entry) link(links, 'Earlier match', entry.previous, open)
  if ('later' in entry) link(links, 'Later reduction', entry.later.id, open)
  occurrences(parent, entry)
}
