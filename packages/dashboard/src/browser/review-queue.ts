/** @file Explain ranked history findings and measured complexity reductions with links to their revisions. */

import type { Report } from '@commit-fit/domain'
import { priorities, reviewHistory } from '@commit-fit/reporting'
import { el } from './element.js'

/**
 * Render five observations per page with an independent filter for review priority.
 * @param root - Repository health panel.
 * @param report - Complete scanned history, in parent-first order.
 * @param open - Handler opening a commit in the change log.
 */
export function reviewQueue(
  root: HTMLElement,
  report: Report,
  open: (id: string) => void,
) {
  const { queue, inventory, improved } = reviewHistory(
    report.commits,
    report.reporting?.functionComplexity,
  )
  if (!queue.length && !inventory && !improved.length) return
  const panel = el(root, 'article', undefined, 'review-queue')
  const heading = el(panel, 'div', undefined, 'row')
  el(heading, 'h2', 'Review priorities')
  const select = el(el(heading, 'label', 'Show evidence', 'inline'), 'select')
  select.add(new Option('All findings · ' + String(queue.length), 'all'))
  for (const level of priorities) {
    const count = queue.filter((f) => f.priority === level).length
    if (count) select.add(new Option(level + ' · ' + String(count), level))
  }
  select.add(
    new Option(
      'Complexity reductions · ' + String(improved.length),
      'improved',
    ),
  )
  el(
    panel,
    'p',
    'Ranked across scanned history. Check the linked revisions before treating an issue as current. ' +
      String(inventory) +
      ' initial observations are recorded separately in the change log.',
  )
  const controls = el(panel, 'div', undefined, 'inline')
  const prev = el(controls, 'button', 'Previous evidence')
  const next = el(controls, 'button', 'Next evidence')
  const status = el(controls, 'span')
  status.setAttribute('role', 'status')
  const list = el(panel, 'ol')
  const size = 5
  let offset = 0
  /**
   * Link to the evidence without changing the report.
   * @param node - Container of the drill-down button.
   * @param label - Action describing the target revision.
   * @param id - Complete Git revision.
   */
  function link(node: HTMLElement, label: string, id: string) {
    el(node, 'button', label + ' ' + id.slice(0, 9), 'link').onclick = () => {
      open(id)
    }
  }
  /**
   * Show a new evidence page from the active selection.
   */
  function draw() {
    const items =
      select.value === 'improved'
        ? improved
        : queue.filter(
            (item) => select.value === 'all' || item.priority === select.value,
          )
    prev.disabled = offset === 0
    next.disabled = offset + size >= items.length
    status.textContent = items.length
      ? String(offset + 1) +
        '–' +
        String(Math.min(items.length, offset + size)) +
        ' of ' +
        String(items.length)
      : 'No matching evidence'
    list.replaceChildren()
    list.start = offset + 1
    for (const entry of items.slice(offset, offset + size)) {
      const li = el(list, 'li')
      const title = el(li, 'div', undefined, 'inline')
      if ('priority' in entry) {
        el(title, 'strong', entry.priority, 'level level-' + entry.priority)
        el(title, 'b', entry.rule)
        el(li, 'p', entry.detail)
        el(
          li,
          'small',
          entry.reason +
            ' · ' +
            String(entry.occurrences) +
            (entry.occurrences === 1
              ? ' matching revision'
              : ' matching revisions'),
        )
      } else {
        el(
          title,
          'strong',
          String(entry.before) + ' → ' + String(entry.after),
          'level level-reduced',
        )
        el(title, 'b', entry.symbol)
        el(li, 'p', entry.path)
        el(
          li,
          'small',
          'Function complexity decreased by ' +
            String(-entry.delta) +
            '. Net file change ' +
            (entry.fileDelta > 0 ? '+' : '') +
            String(entry.fileDelta) +
            '.',
        )
      }
      const links = el(li, 'div', undefined, 'inline')
      link(links, 'Open', entry.id)
      if ('previous' in entry && entry.previous)
        link(links, 'Earlier match', entry.previous)
      if ('later' in entry) link(links, 'Later reduction', entry.later.id)
    }
  }
  select.onchange = () => {
    offset = 0
    draw()
  }
  prev.onclick = () => {
    offset -= size
    draw()
    if (prev.disabled) next.focus()
  }
  next.onclick = () => {
    offset += size
    draw()
    if (next.disabled) prev.focus()
  }
  draw()
}
