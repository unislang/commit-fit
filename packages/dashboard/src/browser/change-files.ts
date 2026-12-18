/** @file Paginate changed paths and exact before and after line ranges for one commit. */

import { el } from './element.js'
import { showDiagram } from './diagram.js'
import type { Commit } from '@commit-fit/domain'
/**
 * Localize change counts.
 * @param value - Numeric value.
 * @returns Display text.
 */
const fmt = (value: number) => value.toLocaleString()
type FileChange = Commit['files'][number]
/**
 * Measure total changed lines.
 * @param f - Changed file.
 * @returns Sum of added and removed lines.
 */
const volume = (f: FileChange) => f.added + f.deleted
const size = 20
/**
 * Render bounded pages of items and expose the current interval.
 * @param root - List destination.
 * @param items - All matching records.
 * @param unit - Accessible item label.
 * @param render - Single row renderer.
 */
function pages<T>(
  root: HTMLElement,
  items: T[],
  unit: string,
  render: (row: HTMLElement, item: T) => void,
) {
  if (items.length <= size) {
    for (const item of items) render(root, item)
    return
  }
  const controls = el(root, 'div', '', 'inline pager')
  const status = el(controls, 'small')
  status.setAttribute('role', 'status')
  const prev = el(controls, 'button', 'Previous ' + unit)
  const next = el(controls, 'button', 'Next ' + unit)
  const list = el(root, 'div')
  let start = 0
  /**
   * Replace the current list page and update its navigation controls.
   */
  function draw() {
    status.textContent =
      fmt(start + 1) +
      '–' +
      fmt(Math.min(start + size, items.length)) +
      ' of ' +
      fmt(items.length) +
      ' ' +
      unit
    prev.disabled = start === 0
    next.disabled = start + size >= items.length
    list.replaceChildren()
    for (const item of items.slice(start, start + size)) render(list, item)
  }

  prev.onclick = () => {
    start -= size
    draw()
    if (prev.disabled) next.focus()
  }
  next.onclick = () => {
    start += size
    draw()
    if (next.disabled) prev.focus()
  }
  draw()
}
/**
 * Show changed line volume by folder with a scoped filter.
 * @param root - Summary container.
 * @param files - Changed files.
 * @param select - Callback selecting a folder.
 */
function footprint(
  root: HTMLElement,
  files: FileChange[],
  select: (folder: string) => void,
) {
  const groups = new Map<
    string,
    { files: number; added: number; deleted: number }
  >()
  for (const f of files) {
    const group = groups.get(f.folder) ?? { files: 0, added: 0, deleted: 0 }
    group.files++
    group.added += f.added
    group.deleted += f.deleted
    groups.set(f.folder, group)
  }
  const ranked = [...groups].sort(([, a], [, b]) => b.files - a.files)
  const max = ranked[0]?.[1].files ?? 1
  el(
    root,
    'h3',
    fmt(files.length) + ' files across ' + fmt(groups.size) + ' folders',
  )
  el(
    root,
    'small',
    'Largest folders by file count. Choose a folder to inspect its paths.',
  )
  const chart = el(root, 'div', '', 'rank footprint')
  for (const [folder, group] of ranked.slice(0, 5)) {
    const row = el(chart, 'button')
    el(row, 'span', folder)
    el(row, 'b', fmt(group.files) + ' files')
    el(row, 'small', '+' + fmt(group.added) + ' / −' + fmt(group.deleted))
    el(row, 'i').style.width = String((100 * group.files) / max) + '%'
    row.onclick = () => {
      select(folder)
    }
  }
}
/**
 * Build searchable file details, diagrams and range breakdowns.
 * @param parent - Commit detail container.
 * @param c - Selected commit.
 * @param change - Formatter for paired complexity observations.
 */
export function changeFiles(
  parent: HTMLElement,
  c: Commit,
  change: (v: { before: number; after: number; delta: number }) => string,
) {
  const large = c.files.length > size
  const graph = el(parent, 'div')
  if (!large) showDiagram(graph, c)
  if (c.findings.length) {
    const alerts = c.findings.length > size ? el(parent, 'details') : parent
    if (alerts !== parent)
      el(alerts, 'summary', fmt(c.findings.length) + ' review alerts')
    pages(alerts, c.findings, 'alerts', (row, f) => {
      el(row, 'p', f.severity + ' · ' + f.rule + ' — ' + f.detail, 'warn')
    })
  }
  if (c.baseline) {
    const inventory = el(parent, 'details', undefined, 'baseline')
    el(
      inventory,
      'summary',
      'Initial inventory · ' +
        fmt(c.baseline.findings.length) +
        ' observations',
    )
    el(
      inventory,
      'p',
      'This revision has no parent. Structural measurements establish a starting point and are excluded from review gates.',
    )
    pages(inventory, c.baseline.findings, 'observations', (row, f) => {
      el(row, 'p', f.rule + ' · ' + f.detail)
    })
  }
  const root = el(parent, 'section', '', 'fileBrowser')
  const search = document.createElement('input')
  let folder = ''
  if (large)
    footprint(root, c.files, (value) => {
      folder = value
      search.value = ''
      draw()
      search.focus()
    })
  const bar = el(root, 'div', '', 'inline')
  bar.hidden = !large
  search.type = 'search'
  search.placeholder = 'Find a path in this commit'
  search.setAttribute('aria-label', search.placeholder)
  bar.append(search)
  const order = el(bar, 'select')
  order.setAttribute('aria-label', 'Sort changed files')
  for (const option of ['Git order', 'Most lines', 'Largest CC rise', 'Path'])
    order.add(new Option(option))
  const all = el(bar, 'button', 'All files')
  const status = el(bar, 'small')
  status.setAttribute('role', 'status')
  const list = el(root, 'div')
  /**
   * Refresh matching files and their line ranges after a filter change.
   */
  function draw() {
    const term = search.value.toLowerCase()
    const files = c.files.filter(
      (f) =>
        (!folder || folder === f.folder) && f.path.toLowerCase().includes(term),
    )
    if (order.selectedIndex === 1) files.sort((a, b) => volume(b) - volume(a))
    if (order.selectedIndex === 2)
      files.sort(
        (a, b) =>
          (b.complexity?.delta ?? -Infinity) -
          (a.complexity?.delta ?? -Infinity),
      )
    if (order.selectedIndex === 3)
      files.sort((a, b) => a.path.localeCompare(b.path))
    status.textContent =
      fmt(files.length) + ' matching' + (folder ? ' · ' + folder : '')
    list.replaceChildren()
    if (!files.length && large) el(list, 'p', 'No matching files.')
    if (files.length)
      pages(list, files, 'paths', (row, f) => {
        const d = el(row, 'section', '', 'fileChange')
        if (large) {
          const show = el(d, 'button', 'Map this file', 'link')
          show.setAttribute('aria-label', 'Map ' + f.path)
          const target = el(d, 'div')
          show.onclick = () => {
            target.replaceChildren()
            showDiagram(target, { ...c, files: [f], findings: [] })
          }
        }
        el(
          d,
          'p',
          (f.binary ? 'binary' : '+' + fmt(f.added) + ' −' + fmt(f.deleted)) +
            '   ' +
            f.path,
          'mono',
        )
        if (f.complexity) {
          el(d, 'div', 'Complexity ' + change(f.complexity), 'range')
          if (f.complexity.functions.length)
            pages(d, f.complexity.functions, 'functions', (node, fn) => {
              el(node, 'div', fn.name + '  ' + change(fn), 'range')
            })
        } else if (f.unmeasured)
          el(d, 'div', 'Unmeasured · ' + f.unmeasured, 'range')
        /**
         * Describe an inclusive changed line interval.
         * @param start - Initial line number.
         * @param n - Number of changed lines.
         * @returns Formatted interval or empty-side label.
         */
        const span = (start: number, n: number) =>
          n === 0
            ? '—'
            : n === 1
              ? String(start)
              : String(start) + '–' + String(start + n - 1)
        if (f.ranges.length)
          pages(d, f.ranges, 'ranges', (d, r) => {
            el(
              d,
              'div',
              'Old ' +
                span(r.oldStart, r.deleted) +
                ' → New ' +
                span(r.newStart, r.added),
              'range',
            )
          })
      })
  }
  search.oninput = draw
  order.oninput = draw
  all.onclick = () => {
    folder = ''
    search.value = ''
    draw()
  }
  draw()
}
