/** @file Window the change log and populate file and evidence details on first expansion. */

import { keys, type Commit, type Evidence } from '@commit-fit/domain'
import { changeFiles } from './change-files.js'
import { pageNumber, pages } from './pagination.js'
import { commitWindow, type WindowMode } from './shared/commit-window.js'
import { el } from './element.js'
import { text } from './locale.js'
import {
  contextLines,
  detailLines,
  summaryStats,
  transition,
  windowStatus,
  type Line,
} from './change-log-text.js'

type Signed = (delta: number) => string
type Navigation = ReturnType<typeof navigation>
type Bounds = ReturnType<typeof commitWindow>

/** State shared by every render of one change log. */
type Log = {
  log: HTMLElement
  more: HTMLButtonElement
  nav: Navigation
  pageSize: number
  linked: ReadonlyMap<string, readonly Evidence[]>
  signed: Signed
}

/**
 * Insert the commit window controls before the log.
 * @param log - Container for collapsible summaries.
 * @param compact - Whether narrow screens need short button labels.
 * @returns The control group, its status line, page field and buttons.
 */
function navigation(log: HTMLElement, compact: boolean) {
  const box = document.createElement('div')
  box.className = 'inline pager window-controls'
  box.setAttribute('role', 'group')
  box.setAttribute('aria-label', text('logNavigation'))
  log.before(box)
  const status = el(box, 'small')
  status.setAttribute('role', 'status')
  const direct = el(box, 'div')
  const newest = el(box, 'button', text('logNewest'))
  const newer = el(
    box,
    'button',
    text(compact ? 'logNewer' : 'logNewerCommits'),
  )
  const older = el(
    box,
    'button',
    text(compact ? 'logOlder' : 'logOlderCommits'),
  )
  const oldest = el(box, 'button', text('logOldest'))
  return { box, status, direct, newest, newer, older, oldest }
}

/**
 * Group external evidence by the commit it cites.
 * @param evidence - Validated events from the complete report.
 * @returns Evidence for each commit ID, in report order.
 */
function byCommit(evidence: readonly Evidence[]) {
  const linked = new Map<string, Evidence[]>()
  for (const item of evidence) {
    const items = linked.get(item.commit) ?? []
    items.push(item)
    linked.set(item.commit, items)
  }
  return linked
}

/**
 * Append each line as a text element with its style class.
 * @param parent - Element that receives the lines.
 * @param tag - Element to create for each line.
 * @param lines - Text and optional class for each line.
 */
function appendLines(parent: HTMLElement, tag: 'span' | 'p', lines: Line[]) {
  for (const line of lines) el(parent, tag, line.text, line.cls)
}

/**
 * Page the external evidence that cites a commit.
 * @param d - Commit details element.
 * @param c - Commit to describe.
 * @param state - Shared log state.
 */
function linkedEvidence(d: HTMLElement, c: Commit, state: Log) {
  const linked = state.linked.get(c.id) ?? []
  pages(d, linked, text('logUnitLinked'), (row, item) => {
    const fields = [item.kind, item.label, item.source, item.status, item.date]
    el(row, 'p', fields.join(' · '))
  })
}

/**
 * Fill an opened commit row with its details, evidence and changed files.
 * @param d - Commit details element.
 * @param c - Commit to describe.
 * @param state - Shared log state.
 */
function fillDetails(d: HTMLElement, c: Commit, state: Log) {
  appendLines(d, 'p', detailLines(c, state.signed))
  contextLines(c).forEach((line) => el(d, 'small', line, 'contextLine'))
  pages(d, c.trailers ?? [], text('logUnitTrailers'), (row, line) => {
    el(row, 'small', line, 'contextLine')
  })
  linkedEvidence(d, c, state)
  if (!c.diffUnavailable)
    changeFiles(d, c, (value) => transition(value, state.signed))
}

/**
 * Append a summary and defer expensive file views until the row is opened.
 * @param state - Shared log state.
 * @param c - Commit to display.
 * @param expand - Whether a direct link targets this single commit.
 * @returns The mounted row and its summary, the focus target for keyboard navigation after paging.
 */
function append(state: Log, c: Commit, expand: boolean) {
  const d = el(state.log, 'details')
  const s = el(d, 'summary')
  const info = el(s, 'b', c.title)
  const meta = el(info, 'span', undefined, 'meta')
  el(meta, 'small', c.date.slice(0, 10))
  el(meta, 'span', c.name)
  el(meta, 'span', c.id.slice(0, 9), 'mono')
  const tags = el(info, 'span', undefined, 'tags')
  for (const label of keys(c, 'Tag')) el(tags, 'span', label, 'tag')
  appendLines(
    el(s, 'span', undefined, 'meta'),
    'span',
    summaryStats(c, state.signed),
  )
  d.ontoggle = () => {
    if (d.open && d.children.length === 1) fillDetails(d, c, state)
  }
  if (expand) d.open = true
  return { row: d, summary: s }
}

/**
 * List the detail trees that fall outside the retained page.
 * @param log - Container for collapsible summaries.
 * @param mode - Relationship between previous and target page.
 * @param pageSize - Commits per page.
 * @returns Trailing rows when prepending, otherwise leading rows.
 */
function staleRows(log: HTMLElement, mode: WindowMode, pageSize: number) {
  const rows = Array.from(log.children)
  const excess = Math.max(0, rows.length - pageSize)
  return mode === 'prepend'
    ? rows.slice(rows.length - excess)
    : rows.slice(0, excess)
}

/**
 * Move focus to newly revealed commits after keyboard or button navigation.
 * @param target - First newly mounted summary, absent for an empty window.
 * @param moveFocus - Whether this update came from navigation.
 */
function reveal(target: HTMLElement | undefined, moveFocus: boolean) {
  if (moveFocus && target) target.focus()
}

/**
 * Release stale detail trees while preserving an adjacent page.
 * @param log - Container for collapsible summaries.
 * @param mode - Relationship between previous and target page.
 * @param pageSize - Commits per page.
 */
function evict(log: HTMLElement, mode: WindowMode, pageSize: number) {
  if (mode === 'replace') log.replaceChildren()
  else for (const row of staleRows(log, mode, pageSize)) row.remove()
}

/**
 * Mount the commits of a new window, newest first, beside the retained page.
 * @param state - Shared log state.
 * @param rows - Filtered commits in parent-first order.
 * @param window - Target window and its offset from the newest commit.
 * @param expand - Whether a direct link targets a single commit.
 * @returns The first newly mounted summary, for focus.
 */
function mount(
  state: Log,
  rows: readonly Commit[],
  window: Bounds & { offset: number },
  expand: boolean,
) {
  const { log } = state
  const { mode, limit, offset } = window
  evict(log, mode, state.pageSize)
  const first = log.firstChild
  const shown = rows.slice(rows.length - limit, rows.length - offset).reverse()
  const mounted = shown.map((c) => append(state, c, expand))
  if (mode === 'prepend')
    for (const item of mounted) log.insertBefore(item.row, first)
  return mounted.map((item) => item.summary)[0]
}

/**
 * Create the windowed pager for one selection. The adjacent page stays mounted
 * for comparison and everything outside the window is evicted.
 * @param state - Shared log state.
 * @param rows - Filtered commits in parent-first order.
 * @param focused - Whether the user drilled into a specific selection.
 * @returns Function that shows the page at an offset from the newest commit.
 */
function pager(state: Log, rows: readonly Commit[], focused: boolean) {
  const { more, nav, pageSize } = state
  let bounds = { start: 0, end: 0 }
  const expand = focused && rows.length === 1
  nav.direct.replaceChildren()
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const setPage = pageNumber(
    nav.direct,
    text('logUnitHistory'),
    pageCount,
    (page) => {
      show((page - 1) * pageSize)
    },
  )
  /**
   * Show the window that starts at an offset from the newest commit.
   * @param offset - Index counted from the newest commit.
   * @param moveFocus - Focus the first newly revealed summary on navigation.
   */
  function show(offset: number, moveFocus = true) {
    const next = commitWindow(bounds, offset, rows.length, pageSize)
    bounds = next
    const { start, end } = next
    const target = mount(state, rows, { ...next, offset }, expand)
    nav.newest.disabled = nav.newer.disabled = start === 0
    nav.oldest.disabled = nav.older.disabled = more.hidden = end === rows.length
    nav.status.textContent = windowStatus(start, end, rows.length)
    setPage(1 + offset / pageSize)
    reveal(target, moveFocus)
  }
  return {
    show,
    /**
     * Read the window that is currently shown.
     * @returns Start and end indexes from the newest commit.
     */
    bounds: () => bounds,
  }
}

/**
 * Start a new selection in newest-first order without changing the report.
 * @param state - Shared log state.
 * @param rows - Filtered commits in parent-first order.
 * @param focused - Whether the user drilled into a specific selection.
 */
function render(state: Log, rows: readonly Commit[], focused: boolean) {
  const { log, more, nav, pageSize } = state
  log.replaceChildren()
  nav.box.hidden = rows.length <= pageSize
  nav.newest.hidden = nav.oldest.hidden = rows.length <= 2 * pageSize
  if (!rows.length) {
    more.hidden = true
    more.onclick = null
    el(log, 'p', text('logEmpty'))
    return
  }
  const { show, bounds } = pager(state, rows, focused)
  nav.newest.onclick = () => {
    show(0)
  }
  nav.newer.onclick = () => {
    show(bounds().start - pageSize)
  }
  more.onclick = nav.older.onclick = () => {
    show(bounds().end)
  }
  nav.oldest.onclick = () => {
    show(Math.floor((rows.length - 1) / pageSize) * pageSize)
  }
  show(0, false)
}

/**
 * Bind an independent change log to its controls and pre-index external evidence by commit.
 * @param log - Container for collapsible summaries.
 * @param more - Button that appends the next page.
 * @param evidence - Validated events from the complete report.
 * @param signed - Formatter shared with the complexity table.
 * @returns Renderer for each new filter selection.
 */
export function changeLog(
  log: HTMLElement,
  more: HTMLButtonElement,
  evidence: readonly Evidence[],
  signed: Signed,
) {
  // Freeze the window size for this log so rotation preserves open commit details.
  const compact =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(max-width: 720px)').matches
  const state: Log = {
    log,
    more,
    nav: navigation(log, compact),
    pageSize: compact ? 10 : 50,
    linked: byCommit(evidence),
    signed,
  }
  return Object.assign(
    (rows: readonly Commit[], focused: boolean) => {
      render(state, rows, focused)
    },
    {
      /** Release paged details and navigation callbacks when leaving this view. */
      dispose() {
        log.replaceChildren()
        more.onclick = null
        state.nav.box.remove()
      },
    },
  )
}
