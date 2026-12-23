/** @file Window the change log and populate file and evidence details on first expansion. */

import { keys, type Commit, type Evidence } from '@commit-fit/domain'
import { changeFiles } from './change-files.js'
import { pageNumber, pages } from './pagination.js'
import { commitWindow } from './shared/commit-window.js'
import { el } from './element.js'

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
  signed: (value: number) => string,
) {
  // Freeze the window size for this log so rotation preserves open commit details.
  const compact =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(max-width: 720px)').matches
  const pageSize = compact ? 10 : 50
  const controls = document.createElement('div')
  controls.className = 'inline pager window-controls'
  controls.setAttribute('role', 'group')
  controls.setAttribute('aria-label', 'Commit navigation')
  log.before(controls)
  const status = el(controls, 'small')
  status.setAttribute('role', 'status')
  const direct = el(controls, 'div')
  const newest = el(controls, 'button', 'Newest')
  const newer = el(controls, 'button', compact ? 'Newer' : 'Newer commits')
  const older = el(controls, 'button', compact ? 'Older' : 'Older commits')
  const oldest = el(controls, 'button', 'Oldest')
  const linked = new Map<string, Evidence[]>()
  for (const item of evidence) {
    const items = linked.get(item.commit) ?? []
    items.push(item)
    linked.set(item.commit, items)
  }
  /**
   * Localize counts for summary and detail rows.
   * @param n - Count of changes, files or lines.
   * @returns Localized label.
   */
  const fmt = (n: number) => n.toLocaleString()
  /**
   * Format a complexity transition and its delta.
   * @param value - Before, after and change values.
   * @returns Human-readable transition.
   */
  const change = (value: { before: number; after: number; delta: number }) =>
    fmt(value.before) +
    ' → ' +
    fmt(value.after) +
    ' (' +
    signed(value.delta) +
    ')'

  /**
   * Summarize project metadata without expanding every dependency or tool.
   * @param d - Active commit detail.
   * @param c - Revision with inferred project data.
   */
  function projectContext(d: HTMLElement, c: Commit) {
    for (const field of ['Project', 'Language', 'Manager', 'Tool', 'Library']) {
      const values = keys(c, field)
      if (values.length)
        el(
          d,
          'small',
          field +
            ' · ' +
            values.slice(0, 12).join(', ') +
            (values.length > 12
              ? ' and ' + fmt(values.length - 12) + ' more'
              : ''),
          'contextLine',
        )
    }
  }
  /**
   * Append a summary and defer expensive file views until the row is opened.
   * @param c - Commit to display.
   * @param expand - Whether a direct link targets this single commit.
   * @returns Focus target for keyboard navigation after paging.
   */
  function append(c: Commit, expand: boolean) {
    const d = el(log, 'details'),
      s = el(d, 'summary')
    const info = el(s, 'b', c.title)
    const meta = el(info, 'span', undefined, 'meta')
    el(meta, 'small', c.date.slice(0, 10))
    el(meta, 'span', c.name)
    el(meta, 'span', c.id.slice(0, 9), 'mono')
    const tags = el(info, 'span', undefined, 'tags')
    for (const label of keys(c, 'Tag')) el(tags, 'span', label, 'tag')
    const stats = el(s, 'span', undefined, 'meta')
    if (c.diffUnavailable)
      el(stats, 'span', 'Diff unavailable · shallow history', 'warn')
    else
      el(
        stats,
        'span',
        fmt(c.files.length) +
          (c.files.length === 1 ? ' file · ' : ' files · ') +
          fmt(c.added + c.deleted) +
          ' lines  (+' +
          fmt(c.added) +
          ' / −' +
          fmt(c.deleted) +
          ')',
        'mono',
      )
    if (c.complexity)
      el(
        stats,
        'span',
        c.baseline
          ? 'Baseline CC ' + fmt(c.complexity.after)
          : 'ΔCC ' + signed(c.complexity.delta),
        'mono',
      )
    if (c.findings.length)
      el(
        stats,
        'span',
        fmt(c.findings.length) +
          (c.findings.length === 1 ? ' alert' : ' alerts'),
        'warn',
      )
    d.ontoggle = () => {
      if (!d.open || d.children.length > 1) return
      if (c.complexity)
        el(
          d,
          'p',
          'Cyclomatic complexity ' +
            (c.baseline
              ? 'baseline ' + fmt(c.complexity.after)
              : change(c.complexity)) +
            ' · ' +
            fmt(c.complexity.measured) +
            ' of ' +
            fmt(c.files.length) +
            ' files measured',
        )
      el(d, 'p', c.id + ' · ' + c.subject)
      el(d, 'p', c.feature + ' · ' + c.reviewed + ' · ' + c.summary)
      if (c.reviewed === 'partial')
        el(
          d,
          'p',
          'Partial model review. Only the beginning of the patch fit the model budget. File totals and rule checks cover the full change.',
          'warn',
        )
      projectContext(d, c)
      pages(d, c.trailers ?? [], 'trailers', (row, line) => {
        el(row, 'small', line, 'contextLine')
      })
      pages(d, linked.get(c.id) ?? [], 'linked records', (row, item) => {
        el(
          row,
          'p',
          [item.kind, item.label, item.source, item.status, item.date].join(
            ' · ',
          ),
        )
      })
      if (!c.diffUnavailable) changeFiles(d, c, change)
    }

    if (expand) d.open = true
    return s
  }
  /**
   * Start a new selection in newest-first order without changing the report.
   * @param rows - Filtered commits in parent-first order.
   * @param focused - Whether the user drilled into a specific selection.
   */
  function render(rows: readonly Commit[], focused: boolean) {
    log.replaceChildren()
    controls.hidden = rows.length <= pageSize
    newest.hidden = oldest.hidden = rows.length <= 2 * pageSize
    if (!rows.length) {
      more.hidden = true
      more.onclick = null
      el(log, 'p', 'No changes match these filters.')
      return
    }
    let bounds = { start: 0, end: 0 }
    direct.replaceChildren()
    const setPage = pageNumber(
      direct,
      'commit history',
      Math.max(1, Math.ceil(rows.length / pageSize)),
      (page) => {
        show((page - 1) * pageSize)
      },
    )
    /**
     * Release stale detail trees while preserving an adjacent page.
     * @param mode - Relationship between previous and target page.
     */
    function evict(mode: ReturnType<typeof commitWindow>['mode']) {
      if (mode === 'replace') log.replaceChildren()
      else
        while (log.childElementCount > pageSize) {
          const stale =
            mode === 'prepend' ? log.lastElementChild : log.firstElementChild
          stale?.remove()
        }
    }
    /**
     * Keep the adjacent page mounted for comparison. Evict everything outside
     * the new window, including any nested diagrams and open file browsers.
     * @param offset - Index counted from the newest commit.
     * @param moveFocus - Focus the first newly revealed summary on navigation.
     */
    function show(offset: number, moveFocus = true) {
      const next = commitWindow(bounds, offset, rows.length, pageSize)
      bounds = next
      const { start, end, mode, limit } = next
      evict(mode)
      const first = log.firstChild
      let target: HTMLElement | undefined
      for (const c of rows
        .slice(rows.length - limit, rows.length - offset)
        .reverse()) {
        const summary = append(c, focused && rows.length === 1)
        if (mode === 'prepend' && summary.parentElement)
          log.insertBefore(summary.parentElement, first)
        target ??= summary
      }
      newest.disabled = newer.disabled = start === 0
      oldest.disabled = older.disabled = more.hidden = end === rows.length
      status.textContent =
        fmt(start + 1) + '–' + fmt(end) + ' of ' + fmt(rows.length) + ' commits'
      setPage(1 + offset / pageSize)
      if (moveFocus) target?.focus()
    }
    newest.onclick = () => {
      show(0)
    }
    newer.onclick = () => {
      show(bounds.start - pageSize)
    }
    more.onclick = older.onclick = () => {
      show(bounds.end)
    }
    oldest.onclick = () => {
      show(Math.floor((rows.length - 1) / pageSize) * pageSize)
    }
    show(0, false)
  }
  return Object.assign(render, {
    /** Release paged details and navigation callbacks when leaving this view. */
    dispose() {
      log.replaceChildren()
      more.onclick = null
      controls.remove()
    },
  })
}
