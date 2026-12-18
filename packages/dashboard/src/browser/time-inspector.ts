/** @file Explain the selected calendar period with linked change details. */

import { type Commit } from '@commit-fit/domain'
import type { Period, QualityMeasure } from '@commit-fit/reporting'
import { el } from './element.js'
import { compact } from './hotspots.js'
export type OpenCommits = (label: string, ids: string[]) => void
/**
 * Calculate the absolute complexity change for ranking.
 * @param c - Single commit.
 * @returns Change magnitude or zero without measurements.
 */
function magnitude(c: Commit) {
  return Math.abs(c.complexity?.delta ?? 0)
}
/**
 * Format metric values while identifying missing data.
 * @param value - Possibly unavailable metric.
 * @returns Localized value or missing-data label.
 */
export function number(value: number | null) {
  return value === null
    ? '—'
    : value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}
/**
 * Describe the active time interval and its most relevant changes.
 * @param root - Inspector region.
 * @param point - Selected period.
 * @param measure - Current quality measure.
 * @param open - Callback opening a selection of commits.
 */
export function inspectPeriod(
  root: HTMLElement,
  point: Period,
  measure: QualityMeasure,
  open: OpenCommits,
) {
  root.replaceChildren()
  const churn = new Map<string, { lines: number; ids: string[] }>()
  const authors = new Map<string, Commit[]>()
  for (const c of point.rows) {
    const items = authors.get(c.author) ?? []
    items.push(c)
    authors.set(c.author, items)
    for (const file of c.files) {
      const entry = churn.get(file.path) ?? { lines: 0, ids: [] }
      entry.lines += file.added + file.deleted
      entry.ids.push(c.id)
      churn.set(file.path, entry)
    }
  }
  const head = el(root, 'div', undefined, 'row')
  el(head, 'h2', 'Changes · ' + point.date)
  const all = el(
    head,
    'button',
    'Open ' +
      number(point.rows.length) +
      (point.rows.length === 1 ? ' commit' : ' commits'),
    'action-button',
  )
  all.onclick = () => {
    open(
      point.date,
      point.rows.map((c) => c.id),
    )
  }
  const bins = el(root, 'div', undefined, 'period-metrics')
  for (const [label, value] of [
    ['Files', churn.size],
    ['Added', point.rows.reduce((n, c) => n + c.added, 0)],
    ['Deleted', point.rows.reduce((n, c) => n + c.deleted, 0)],
    ['Contributors', authors.size],
  ] as const) {
    const item = el(bins, 'div')
    el(item, 'small', label)
    el(item, 'strong', number(value))
  }
  const grid = el(root, 'div', undefined, 'plots')
  const files = el(grid, 'section')
  el(files, 'h3', 'Most changed files')
  const sorted = [...churn].sort((a, b) => b[1].lines - a[1].lines)
  const max = Math.max(1, sorted[0]?.[1].lines ?? 0)
  for (const [path, entry] of sorted.slice(0, 5)) {
    const button = el(files, 'button', undefined, 'lens-row')
    button.title = path
    button.setAttribute(
      'aria-label',
      path + ' · ' + number(entry.lines) + ' lines changed',
    )
    el(button, 'span', compact(path))
    el(button, 'b', number(entry.lines) + ' lines')
    el(button, 'i').style.width = String((100 * entry.lines) / max) + '%'
    button.onclick = () => {
      open(path, entry.ids)
    }
  }
  const people = el(grid, 'section')
  el(people, 'h3', 'Contributions')
  for (const [id, list] of [...authors]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 5)) {
    const button = el(people, 'button', undefined, 'lens-row')
    el(button, 'span', list[0]?.name || id)
    el(
      button,
      'b',
      number(list.length) + (list.length === 1 ? ' commit' : ' commits'),
    )
    el(button, 'i').style.width =
      String((100 * list.length) / point.rows.length) + '%'
    button.onclick = () => {
      open(
        id,
        list.map((c) => c.id),
      )
    }
  }
  const evidence = el(root, 'section', undefined, 'period-evidence')
  el(evidence, 'h3', 'Review guidance')
  const complexity = measure === 'Cyclomatic complexity'
  let guidance: string
  if (!point.eligible)
    guidance =
      'No measurement available. Check language support or model review coverage.'
  else if (!point.selected.length)
    guidance =
      'No matching signals in the measured changes. Check coverage before drawing conclusions.'
  else if (complexity)
    guidance =
      'Inspect the largest branch changes. Look for decisions that can be isolated and test both outcomes.'
  else if (measure === 'Corrective changes')
    guidance =
      'Check the original change and verify the follow-up includes a regression test.'
  else
    guidance =
      'Review the evidence in each patch and verify the suspected behavior with a focused test.'
  el(evidence, 'p', guidance)
  const changes = [...point.selected]
  if (complexity) changes.sort((a, b) => magnitude(b) - magnitude(a))
  for (const c of changes.slice(0, 4)) {
    const button = el(evidence, 'button', undefined, 'lens-row')
    el(button, 'span', c.title)
    el(button, 'b', c.id.slice(0, 9), 'mono')
    const finding =
      c.findings.find((f) => f.rule === 'DIFF defect signal') ?? c.findings[0]
    if (complexity)
      el(
        button,
        'small',
        'Complexity change ' + number(c.complexity?.delta ?? 0),
      )
    else if (finding) el(button, 'small', finding.detail)
    button.onclick = () => {
      open(c.title, [c.id])
    }
  }
}
