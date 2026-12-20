/** @file Display contribution history, finding patterns and evidence for linked follow-ups. */

import type { Profile } from '@commit-fit/domain'
import { evidenceBrowser } from './evidence-browser.js'
import { paginate } from './pagination.js'
import { el } from './element.js'

type Select = (value: string) => void

/**
 * Create a captioned table with labeled columns.
 * @param root - Parent section.
 * @param caption - Accessible title.
 * @param headings - Column labels.
 * @returns New table body for detail rows.
 */
function table(root: HTMLElement, caption: string, headings: string[]) {
  const grid = el(root, 'table')
  el(grid, 'caption', caption)
  const row = grid.createTHead().insertRow()
  for (const heading of headings) el(row, 'th', heading).scope = 'col'
  return grid.createTBody()
}
/**
 * List rule frequencies for a contributor.
 * @param root - Detail region.
 * @param p - Contributor profile.
 */
function findings(root: HTMLElement, p: Profile) {
  const sorted = Object.entries(p.patterns).sort(([, a], [, b]) => b - a)
  if (!sorted.length) {
    el(root, 'p', 'No review findings in this scan.', 'profile-empty')
    return
  }
  const controls = el(root, 'div')
  const body = table(root, 'Review findings', ['Rule', 'Commits'])
  paginate(controls, sorted, 'rules', { size: 5 }, (rows) => {
    body.replaceChildren()
    for (const [rule, count] of rows) {
      const row = body.insertRow()
      el(row, 'th', rule).scope = 'row'
      const cell = el(row.insertCell(), 'span', undefined, 'pattern-count')
      const bar = el(cell, 'span')
      el(bar, 'i').style.width =
        String((100 * count) / Math.max(1, p.count)) + '%'
      el(cell, 'b', count.toLocaleString())
    }
  })
}
/**
 * Render links between earlier changes and corrective commits.
 * @param root - Detail region.
 * @param p - Contributor profile.
 * @param open - Selection callback for related revisions.
 */
function followups(root: HTMLElement, p: Profile, open: Select) {
  if (!p.signals.length) {
    el(root, 'p', 'No linked fixes or reverts in this scan.', 'profile-empty')
    return
  }
  el(root, 'h3', 'Linked changes')
  evidenceBrowser(
    root,
    p.signals,
    {
      unit: 'linked changes',
      positive: 'Fixes',
      negative: 'Reverts',
      /**
       * Identify observations in the first outcome group.
       * @param item - Individual evidence record.
       * @returns Whether the first outcome applies.
       */
      match: (item) => item.kind === 'fix',
    },
    (target, rows) => {
      const body = table(target, 'Linked changes', [
        'Date',
        'Type',
        'Original',
        'Follow-up',
      ])
      for (const link of rows) {
        const row = body.insertRow()
        const date = link.date.slice(0, 10)
        el(row.insertCell(), 'time', date).dateTime = date
        el(row.insertCell(), 'span', link.kind, 'tag')
        for (const [role, id] of [
          ['original', link.id],
          ['follow-up', link.source],
        ] as const) {
          const control = el(
            row.insertCell(),
            'button',
            id.slice(0, 10),
            'link mono',
          )
          control.setAttribute('aria-label', 'Open ' + role + ' commit ' + id)
          control.onclick = () => {
            open(id)
          }
        }
      }
    },
  )
}
/**
 * Build expandable profiles for contributors in the visible selection.
 * @param root - Profile list.
 * @param profiles - Profiles computed over the full scan.
 * @param visible - Author identifiers currently visible.
 * @param filter - Author filter callback.
 * @param open - Callback opening linked revisions.
 */
export function contributorHistory(
  root: HTMLElement,
  profiles: Profile[],
  visible: Set<string>,
  filter: Select,
  open: Select,
) {
  const matches = profiles.filter((p) => visible.has(p.author))
  const controls = el(root, 'div')
  paginate(controls, matches, 'contributors', { size: 20 }, (rows) => {
    while (controls.nextSibling) controls.nextSibling.remove()
    for (const p of rows) {
      const item = el(root, 'details')
      const summary = el(item, 'summary')
      const identity = el(summary, 'span', undefined, 'profile-name')
      el(identity, 'b', p.name || p.author)
      if (p.review) el(identity, 'span', 'Pair review', 'warn')
      const stats = el(summary, 'span', undefined, 'profile-stats')
      for (const [n, unit] of [
        [p.count, 'commit'],
        [p.churn, 'line changed'],
        [p.signals.length, 'linked change'],
      ] as const) {
        const stat = el(stats, 'span')
        el(stat, 'b', n.toLocaleString())
        const label =
          n === 1
            ? unit
            : unit === 'line changed'
              ? 'lines changed'
              : unit + 's'
        el(stat, 'span', ' ' + label)
      }
      item.ontoggle = () => {
        if (!item.open || item.children.length > 1) return
        const body = el(item, 'div', undefined, 'profile-body')
        const bar = el(body, 'div', undefined, 'profile-tools')
        el(bar, 'span', p.author)
        const button = el(bar, 'button', 'Filter by author')
        button.setAttribute('aria-label', 'Filter by author ' + p.author)
        button.onclick = () => {
          filter(p.author)
        }
        const panes = el(body, 'div', undefined, 'profile-panes')
        findings(el(panes, 'section'), p)
        followups(el(panes, 'section'), p, open)
      }
    }
    if (!rows.length)
      el(
        root,
        'p',
        'No contributors match the current filters.',
        'profile-empty',
      )
  })
}
