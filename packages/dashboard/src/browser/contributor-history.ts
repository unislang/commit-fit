/** @file Display contribution history, finding patterns and evidence for linked follow-ups. */

import type { Profile, ProfileSignal } from '@commit-fit/domain'
import { html, render } from 'lit-html'
import { text as message, number } from './locale.js'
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
    el(root, 'p', message('emptyRules'), 'profile-empty')
    return
  }
  const controls = el(root, 'div')
  const body = table(root, message('reviewFindings'), [
    message('rule'),
    message('Commits'),
  ])
  paginate(controls, sorted, message('rules'), { size: 5 }, (rows) => {
    body.replaceChildren()
    for (const [rule, count] of rows) {
      const row = body.insertRow()
      el(row, 'th', rule).scope = 'row'
      const cell = el(row.insertCell(), 'span', undefined, 'pattern-count')
      const bar = el(cell, 'span')
      el(bar, 'i').style.width =
        String((100 * count) / Math.max(1, p.count)) + '%'
      el(cell, 'b', number(count))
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
    el(root, 'p', message('emptyLinks'), 'profile-empty')
    return
  }
  el(root, 'h3', message('links'))
  evidenceBrowser(
    root,
    p.signals,
    {
      unit: 'linked changes',
      positive: message('fixes'),
      negative: message('reverts'),
      /**
       * Identify observations in the first outcome group.
       * @param item - Individual evidence record.
       * @returns Whether the first outcome applies.
       */
      match: (item) => item.kind === 'fix',
    },
    (target, rows) => {
      linkedRows(target, rows, open)
    },
  )
}
/**
 * Render one linked-change page and its accessible actions.
 * @param target - Page host.
 * @param rows - Visible correction links.
 * @param open - Revision selection.
 */
function linkedRows(target: HTMLElement, rows: ProfileSignal[], open: Select) {
  const body = table(target, message('links'), [
    message('date'),
    message('Type'),
    message('original'),
    message('followUp'),
  ])
  for (const link of rows) {
    const row = body.insertRow()
    const date = link.date.slice(0, 10)
    el(row.insertCell(), 'time', date).dateTime = date
    el(row.insertCell(), 'span', link.kind, 'tag')
    for (const [role, id] of [
      ['originalCommit', link.id],
      ['relatedCommit', link.source],
    ] as const) {
      const control = el(
        row.insertCell(),
        'button',
        id.slice(0, 10),
        'link mono',
      )
      control.setAttribute('aria-label', message(role, { id }))
      control.onclick = () => {
        open(id)
      }
    }
  }
}
/**
 * Render a localized profile heading at all display sizes.
 * @param item - Owner disclosure.
 * @param p - Contributor profile.
 */
function profileSummary(item: HTMLDetailsElement, p: Profile) {
  const stats = [
    [p.count, 'profileCommit'],
    [p.churn, 'profileLine'],
    [p.signals.length, 'profileLink'],
  ] as const
  const summary = el(item, 'summary')
  render(
    html`<span class="profile-name"
        ><b>${p.name || p.author}</b
        >${p.review ? html`<span class="warn">${message('pair')}</span>` : null}</span
      >
      <span class="profile-stats"
        >${stats.map(([count, label]) => html`<span><b>${number(count)}</b><span> ${message(label, { count })}</span></span>`)}</span
      >`,
    summary,
  )
}
/**
 * Render contributor totals without creating the detailed evidence until requested.
 * @param root - Contributor list.
 * @param p - Immutable contributor profile.
 * @param filter - Select this contributor.
 * @param open - Open a linked revision.
 */
function profile(root: HTMLElement, p: Profile, filter: Select, open: Select) {
  const item = el(root, 'details')
  profileSummary(item, p)
  item.ontoggle = () => {
    if (!item.open || item.children.length > 1) return
    const body = el(item, 'div', undefined, 'profile-body')
    const bar = el(body, 'div', undefined, 'profile-tools')
    el(bar, 'span', p.author)
    const button = el(bar, 'button', message('filterAuthor'))
    button.setAttribute(
      'aria-label',
      message('filterName', { author: p.author }),
    )
    button.onclick = () => {
      filter(p.author)
    }
    const panes = el(body, 'div', undefined, 'profile-panes')
    findings(el(panes, 'section'), p)
    followups(el(panes, 'section'), p, open)
  }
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
  paginate(controls, matches, message('authorUnit'), { size: 20 }, (rows) => {
    clearAfter(controls)
    for (const p of rows) {
      profile(root, p, filter, open)
    }
    if (!rows.length) el(root, 'p', message('noContributors'), 'profile-empty')
  })
}
/**
 * Remove everything rendered after the paging controls.
 * @param controls - Paging controls that stay in place.
 */
function clearAfter(controls: HTMLElement) {
  while (controls.nextSibling) controls.nextSibling.remove()
}
