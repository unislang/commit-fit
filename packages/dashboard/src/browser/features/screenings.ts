/** @file Display review signals directly below the comparison with evidence, checks and commit links. */
import type { Diagnostic, Entry } from '@commit-fit/reporting'
import { el } from '../element.js'
import { paginate } from '../pagination.js'
/**
 * Keep insights collapsed and show at most five detailed recommendations at once.
 * @param root - Active report region.
 * @param findings - Signals computed for this selection.
 * @param select - Inspect matching commits.
 */
export function screenings(
  root: HTMLElement,
  findings: readonly Diagnostic[],
  select: (entry: Entry) => void,
) {
  if (!findings.length) return
  const group = el(root, 'details', undefined, 'screenings')
  el(group, 'summary', 'Review signals · ' + findings.length.toLocaleString())
  const controls = el(group, 'div')
  const list = el(group, 'div')
  paginate(controls, findings, 'review signals', { size: 5 }, (rows) => {
    list.replaceChildren()
    for (const finding of rows) {
      const { family, ids, evidence, confidence, action, verify } = finding
      const card = el(list, 'section')
      const heading = el(card, 'div', undefined, 'row')
      el(heading, 'h3', family)
      el(heading, 'small', confidence)
      el(card, 'p', evidence)
      el(card, 'p', action)
      el(card, 'small', verify)
      el(
        card,
        'button',
        'Inspect changes · ' + ids.length.toLocaleString(),
        'link',
      ).onclick = () => {
        select({ label: family, ids, detail: evidence, value: ids.length })
      }
    }
  })
}
