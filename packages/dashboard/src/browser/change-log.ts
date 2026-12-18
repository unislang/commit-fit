/** @file Append pages of commits and populate file and evidence details on first expansion. */

import { keys, type Commit, type Evidence } from '@commit-fit/domain'
import { changeFiles } from './change-files.js'
import { el } from './element.js'

const pageSize = 50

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
      for (const field of [
        'Project',
        'Language',
        'Manager',
        'Tool',
        'Library',
      ]) {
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
      for (const line of c.trailers ?? []) el(d, 'small', line, 'contextLine')
      for (const item of linked.get(c.id) ?? [])
        el(
          d,
          'p',
          [item.kind, item.label, item.source, item.status, item.date].join(
            ' · ',
          ),
        )
      changeFiles(d, c, change)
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
    if (!rows.length) el(log, 'p', 'No changes match these filters.')
    let end = rows.length
    /**
     * Append the next older page, keeping earlier details and file filters intact.
     * @returns The first appended summary, if any.
     */
    function nextPage() {
      const start = Math.max(0, end - pageSize)
      const page = rows.slice(start, end).reverse()
      end = start
      more.hidden = end === 0
      const summaries = page.map((c) => append(c, focused && rows.length === 1))
      return summaries[0]
    }
    more.onclick = () => {
      nextPage()?.focus()
    }
    nextPage()
  }
  return render
}
