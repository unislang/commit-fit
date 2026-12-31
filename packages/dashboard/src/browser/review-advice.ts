/** @file Word the next verification step for a historical finding or a measured complexity reduction. */

import type { Reduction, ReviewItem } from '@commit-fit/reporting'
import { el } from './element.js'
import { signed } from './review-chart.js'

type Guidance = readonly [title: string, text: string]

/**
 * Describe the net effect on the containing file in a sentence.
 * @param fileDelta - Net complexity change across the file.
 * @returns Wording for growth, reduction or no change.
 */
function fileNote(fileDelta: number) {
  if (fileDelta > 0) return 'File complexity rose. Check where decisions moved.'
  if (fileDelta < 0) return 'File complexity also fell.'
  return 'Total file complexity stayed the same.'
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
  el(note, 'span', fileNote(entry.fileDelta))
}

/**
 * Choose the action for a reduction from what remains in the function and its file.
 * @param entry - Measured change in one surviving named function.
 * @param threshold - Inclusive score that warrants review.
 * @returns Action heading and its explanation.
 */
function reductionGuidance(entry: Reduction, threshold: number): Guidance {
  if (entry.after >= threshold)
    return [
      'Review remaining branches',
      'Start with the paths that are hardest to test.',
    ]
  if (entry.fileDelta > 0)
    return ['Inspect file growth', 'Check which helpers added new branches.']
  return ['Verify behavior with tests', 'Check that the same cases still pass.']
}

/**
 * Explain the difference between a local improvement and the net effect across the file.
 * @param parent - Action column for this revision.
 * @param entry - Measured change in one surviving named function.
 * @param threshold - Inclusive score that warrants review.
 */
export function reductionAdvice(
  parent: HTMLElement,
  entry: Reduction,
  threshold: number,
) {
  const [title, text] = reductionGuidance(entry, threshold)
  el(parent, 'b', title)
  el(parent, 'p', text)
  fileBalance(parent, entry)
}

/**
 * Recognise a score attributed to an unnamed callback, which can move between revisions.
 * @param finding - Historical evidence with an optional symbol.
 * @returns Whether the measured symbol is an anonymous callback.
 */
function anonymous(finding: ReviewItem) {
  return Boolean(finding.location?.symbol?.includes('(anonymous)'))
}

/**
 * Choose the action for a measured finding.
 * @param finding - Historical evidence and ranking rationale.
 * @returns Action heading and its explanation.
 */
function findingGuidance(finding: ReviewItem): Guidance {
  if (anonymous(finding))
    return [
      'Verify the callback in the latest code',
      'Anonymous callbacks can move. This score applies to the linked change.',
    ]
  const title =
    finding.rule === 'Complexity increase'
      ? 'Check branch coverage'
      : 'Inspect the changed logic'
  return [title, finding.reason]
}

/**
 * Keep scanner text available while drawing attention to the next verification step.
 * @param parent - Action column for this finding.
 * @param finding - Historical evidence and ranking rationale.
 * @param measured - Whether a chart already provides the before and after values.
 */
export function findingAdvice(
  parent: HTMLElement,
  finding: ReviewItem,
  measured: boolean,
) {
  if (!measured) {
    el(parent, 'b', 'What to check')
    el(parent, 'p', finding.detail)
    return
  }
  const [title, text] = findingGuidance(finding)
  el(parent, 'b', title)
  el(parent, 'p', text)
  const more = el(parent, 'details')
  el(more, 'summary', 'Review guidance')
  el(more, 'p', finding.detail)
}
