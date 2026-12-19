/** @file Present a single historical observation with a local comparison scale and an explicit review action. */

import type { Commit } from '@commit-fit/domain'
import type { reviewHistory, ReviewItem } from '@commit-fit/reporting'
import { el } from './element.js'

export type Reduction = ReturnType<typeof reviewHistory>['improved'][number]
type Evidence = ReviewItem | Reduction
type Comparison = {
  label: string
  before: number
  after: number
  later?: number
  threshold?: number
}
const measures = new Map([
  ['Long Method', 'Method length in lines'],
  ['Loop nesting', 'Nested loop levels'],
  ['Nested conditionals', 'Conditional levels'],
  ['Switch Statements', 'Switch cases'],
])

/**
 * Derive the metric only when both numeric observations are available.
 * @param entry - A ranked finding or a measured reduction.
 * @param threshold - Inclusive threshold for function complexity only.
 * @returns A chart comparison, or no chart when measurement data is unavailable.
 */
function comparison(
  entry: Evidence,
  threshold: number,
): Comparison | undefined {
  const label = 'Cyclomatic complexity'
  if (!('priority' in entry))
    return { label, threshold, before: entry.before, after: entry.after }
  const { before, after } = entry.location ?? {}
  if (before === undefined || after === undefined) return
  if (entry.rule === 'Complexity increase')
    return {
      label,
      threshold,
      before,
      after,
      ...(entry.later ? { later: entry.later.after } : {}),
    }
  const metric = measures.get(entry.rule)
  if (metric) return { label: metric, before, after }
  return undefined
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
  return (
    String(amount) +
    (amount === 1 ? ' point ' : ' points ') +
    (value > threshold ? 'above' : 'below') +
    ' threshold'
  )
}

/**
 * Show a zero-based comparison with an aligned reference line on each complexity bar.
 * @param parent - Container for the comparison.
 * @param values - Original, changed and optionally later measurements in a common unit.
 */
function bars(parent: HTMLElement, values: Comparison) {
  const { before, after, later, threshold, label } = values
  const scale = Math.max(1, before, after, later ?? 0, threshold ?? 0)
  const figure = el(parent, 'figure', undefined, 'review-chart')
  const caption = el(figure, 'figcaption')
  el(caption, 'b', label)
  if (threshold !== undefined) {
    el(caption, 'span', 'Review ≥ ' + String(threshold), 'review-marker')
    figure.style.setProperty('--limit', String((threshold / scale) * 100) + '%')
  }
  const scores: [string, number][] = [
    ['Before', before],
    ['After', after],
  ]
  if (later !== undefined) scores.push(['Later', later])
  for (const [index, reading] of scores.entries()) {
    scoreBar(figure, values, scale, index, reading)
  }
  const note = el(figure, 'small', undefined, 'review-distance')
  if (threshold !== undefined) {
    note.textContent =
      (later === undefined ? '' : 'Later · ') +
      distance(later ?? after, threshold)
  } else {
    note.textContent = 'Change ' + signed(after - before)
  }
}

/**
 * Format a change with a visible positive sign, leaving zero neutral.
 * @param value - Signed difference.
 * @returns Plain numeric label.
 */
function signed(value: number) {
  return (value > 0 ? '+' : '') + String(value)
}

/**
 * Reconcile the measured function delta with the net change in its containing file.
 * @param parent - Location below the immediate review action.
 * @param entry - Scores from the same file and revision.
 */
function fileBalance(parent: HTMLElement, entry: Reduction) {
  const note = el(parent, 'div', undefined, 'review-file')
  const balance = el(note, 'dl')
  for (const [label, amount] of [
    ['Function', entry.delta],
    ['Other code', entry.fileDelta - entry.delta],
    ['Net file change', entry.fileDelta],
  ] as const) {
    const term = el(balance, 'div')
    el(term, 'dt', label + ' ')
    el(term, 'dd', signed(amount))
  }
  el(
    note,
    'span',
    entry.fileDelta > 0
      ? 'File complexity rose. Check where decisions moved.'
      : entry.fileDelta < 0
        ? 'File complexity also fell.'
        : 'Total file complexity stayed the same.',
  )
}

/**
 * Explain the difference between a local improvement and the net effect across the file.
 * @param parent - Action column for this revision.
 * @param entry - Measured change in one surviving named function.
 * @param threshold - Inclusive score that warrants review.
 */
function reductionAdvice(
  parent: HTMLElement,
  entry: Reduction,
  threshold: number,
) {
  const watch = entry.after >= threshold
  el(
    parent,
    'b',
    watch
      ? 'Review remaining branches'
      : entry.fileDelta > 0
        ? 'Inspect file growth'
        : 'Verify behavior with tests',
  )
  el(
    parent,
    'p',
    watch
      ? 'Start with the paths that are hardest to test.'
      : entry.fileDelta > 0
        ? 'Check which helpers added new branches.'
        : 'Check that the same cases still pass.',
  )
  fileBalance(parent, entry)
}

/**
 * Keep scanner text available while drawing attention to the next verification step.
 * @param parent - Action column for this finding.
 * @param finding - Historical evidence and ranking rationale.
 * @param measured - Whether a chart already provides the before and after values.
 */
function findingAdvice(
  parent: HTMLElement,
  finding: ReviewItem,
  measured: boolean,
) {
  if (!measured) {
    el(parent, 'b', 'What to check')
    el(parent, 'p', finding.detail)
    return
  }
  const callback = finding.location?.symbol?.includes('(anonymous)')
  el(
    parent,
    'b',
    callback
      ? 'Verify the callback in the latest code'
      : finding.rule === 'Complexity increase'
        ? 'Check branch coverage'
        : 'Inspect the changed logic',
  )
  el(
    parent,
    'p',
    callback
      ? 'Anonymous callbacks can move. This score applies to the linked change.'
      : finding.reason,
  )
  const more = el(parent, 'details')
  el(more, 'summary', 'Review guidance')
  el(more, 'p', finding.detail)
}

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
  const location = 'priority' in entry ? entry.location : entry
  const name = location?.symbol || commit?.title
  if (name) el(parent, 'h3', name)
  if (location) {
    const suffix = 'line' in location ? ' · Line ' + String(location.line) : ''
    el(parent, 'div', location.path + suffix, 'review-path')
  }
  sourceLinks(parent, entry, open)
}

/**
 * Select the left bar independently of the function score badge.
 * @param entry - Ranked finding or function reduction at a specific revision.
 * @param threshold - Inclusive function complexity review threshold.
 * @returns The finding priority or the combined function and file signal.
 */
function rowSignal(entry: Evidence, threshold: number) {
  if ('priority' in entry) return entry.priority
  return entry.after >= threshold || entry.fileDelta > 0
    ? 'Caution'
    : 'Improved'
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
  const visual = el(li, 'div')
  if (chart) bars(visual, chart)
  else if ('priority' in entry) {
    el(visual, 'b', 'Why it matters')
    el(visual, 'p', entry.reason)
    if (entry.location?.basis === 'pattern')
      el(visual, 'small', 'Text match only · verify the source')
  }
  const guidance = el(li, 'div', undefined, 'review-action')
  if ('priority' in entry) findingAdvice(guidance, entry, Boolean(chart))
  else reductionAdvice(guidance, entry, threshold)
}
/**
 * Label a reduction independently of the priority on a historical finding.
 * @param parent - Source heading.
 * @param entry - Evidence being examined.
 * @param threshold - Review threshold.
 */
function sourceBadge(parent: HTMLElement, entry: Evidence, threshold: number) {
  const finding = 'priority' in entry
  const badge = el(parent, 'div', undefined, 'review-source')
  const atRisk = !finding && entry.after >= threshold
  el(
    badge,
    'span',
    finding
      ? entry.priority
      : atRisk
        ? 'Still needs review'
        : 'Below threshold',
    'review-badge',
  )
  el(
    badge,
    'span',
    finding
      ? entry.rule
      : String(-entry.delta) +
          (entry.delta === -1 ? ' point lower' : ' points lower'),
    'review-rule',
  )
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
  const { before, after, threshold } = values
  const row = el(figure, 'div', undefined, 'review-bar')
  el(row, 'span', name)
  const track = el(row, 'span', undefined, 'review-track')
  track.setAttribute('aria-hidden', 'true')
  const mark = el(track, 'span')
  mark.style.width = String((value / scale) * 100) + '%'
  if (index !== 0 && threshold !== undefined) {
    if (value >= threshold) mark.className = 'above'
    else if (value < after || value < before) mark.className = 'below'
  }
  el(row, 'b', value)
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
  if ('priority' in entry && entry.occurrences > 1)
    el(parent, 'small', String(entry.occurrences) + ' matching revisions')
}
