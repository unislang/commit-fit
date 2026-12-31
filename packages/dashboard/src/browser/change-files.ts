/** @file Paginate changed paths and exact before and after line ranges for one commit. */

import { pages } from './pagination.js'
import { el } from './element.js'
import { showDiagram } from './diagram.js'
import type { Commit, ChangedFile } from '@commit-fit/domain'

type Change = (v: { before: number; after: number; delta: number }) => string
type Tally = { files: number; added: number; deleted: number }
type Query = { folder: string; term: string; order: number }
type FileView = { commit: Commit; large: boolean; change: Change }

/**
 * Localize change counts.
 * @param value - Numeric value.
 * @returns Display text.
 */
const fmt = (value: number) => value.toLocaleString()
/**
 * Measure total changed lines.
 * @param f - Changed file.
 * @returns Sum of added and removed lines.
 */
const volume = (f: ChangedFile) => f.added + f.deleted
/**
 * Rank a file by its complexity increase, placing unmeasured files last.
 * @param f - Changed file.
 * @returns Complexity delta, or negative infinity without a measurement.
 */
const rise = (f: ChangedFile) => f.complexity?.delta ?? -Infinity
const size = 20
const sorters = new Map<number, (a: ChangedFile, b: ChangedFile) => number>([
  [1, (a, b) => volume(b) - volume(a)],
  [2, (a, b) => rise(b) - rise(a)],
  [3, (a, b) => a.path.localeCompare(b.path)],
])

/**
 * Total files and changed lines for each folder.
 * @param files - Changed files.
 * @returns Totals by folder in first-seen order.
 */
function folderTotals(files: ChangedFile[]) {
  const groups = new Map<string, Tally>()
  for (const f of files) {
    const group = groups.get(f.folder) ?? { files: 0, added: 0, deleted: 0 }
    group.files++
    group.added += f.added
    group.deleted += f.deleted
    groups.set(f.folder, group)
  }
  return groups
}
/**
 * Show changed line volume by folder with a scoped filter.
 * @param root - Summary container.
 * @param files - Changed files.
 * @param select - Callback selecting a folder.
 */
function footprint(
  root: HTMLElement,
  files: ChangedFile[],
  select: (folder: string) => void,
) {
  const groups = folderTotals(files)
  const ranked = [...groups].sort(([, a], [, b]) => b.files - a.files)
  const max = ranked.reduce((most, [, group]) => Math.max(most, group.files), 1)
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
 * Choose where review alerts go, folding a long list behind a disclosure.
 * @param parent - Commit detail container.
 * @param count - Number of review alerts.
 * @returns The container itself, or a new disclosure inside it.
 */
function alertHost(parent: HTMLElement, count: number) {
  if (count <= size) return parent
  const details = el(parent, 'details')
  el(details, 'summary', fmt(count) + ' review alerts')
  return details
}
/**
 * List the review alerts raised by a commit.
 * @param parent - Commit detail container.
 * @param c - Selected commit.
 */
function alerts(parent: HTMLElement, c: Commit) {
  if (!c.findings.length) return
  pages(
    alertHost(parent, c.findings.length),
    c.findings,
    'alerts',
    (row, f) => {
      el(row, 'p', f.severity + ' · ' + f.rule + ' — ' + f.detail, 'warn')
    },
  )
}
/**
 * List the structural starting point recorded for a parentless revision.
 * @param parent - Commit detail container.
 * @param c - Selected commit.
 */
function inventory(parent: HTMLElement, c: Commit) {
  if (!c.baseline) return
  const details = el(parent, 'details', undefined, 'baseline')
  el(
    details,
    'summary',
    'Initial inventory · ' + fmt(c.baseline.findings.length) + ' observations',
  )
  el(
    details,
    'p',
    'This revision has no parent. Structural measurements establish a starting point and are excluded from review gates.',
  )
  pages(details, c.baseline.findings, 'observations', (row, f) => {
    el(row, 'p', f.rule + ' · ' + f.detail)
  })
}
/**
 * Build the search, sort and reset controls above the file list.
 * @param root - File browser section.
 * @param search - Path search input to place in the bar.
 * @param large - Whether the commit needs the controls to be visible.
 * @returns Sort selector, reset action, live status and list region.
 */
function toolbar(root: HTMLElement, search: HTMLInputElement, large: boolean) {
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
  return { order, all, status, list: el(root, 'div') }
}
/**
 * Describe an inclusive changed line interval.
 * @param start - Initial line number.
 * @param n - Number of changed lines.
 * @returns Formatted interval or empty-side label.
 */
function span(start: number, n: number) {
  if (n === 0) return '—'
  return n === 1 ? String(start) : String(start) + '–' + String(start + n - 1)
}
/**
 * Offer a diagram limited to one file of a large commit.
 * @param d - File detail section.
 * @param c - Selected commit.
 * @param f - Changed file to map.
 */
function mapAction(d: HTMLElement, c: Commit, f: ChangedFile) {
  const show = el(d, 'button', 'Map this file', 'link')
  show.setAttribute('aria-label', 'Map ' + f.path)
  const target = el(d, 'div')
  show.onclick = () => {
    target.replaceChildren()
    showDiagram(target, { ...c, files: [f], findings: [] })
  }
}
/**
 * Explain why a file has no complexity measurement, when a reason was recorded.
 * @param d - File detail section.
 * @param f - Changed file.
 */
function unmeasuredNote(d: HTMLElement, f: ChangedFile) {
  if (f.unmeasured) el(d, 'div', 'Unmeasured · ' + f.unmeasured, 'range')
}
/**
 * Show the complexity change of a file and of each measured function.
 * @param d - File detail section.
 * @param f - Changed file.
 * @param change - Formatter for paired complexity observations.
 */
function complexityRange(d: HTMLElement, f: ChangedFile, change: Change) {
  if (!f.complexity) {
    unmeasuredNote(d, f)
    return
  }
  el(d, 'div', 'Complexity ' + change(f.complexity), 'range')
  if (f.complexity.functions.length)
    pages(d, f.complexity.functions, 'functions', (node, fn) => {
      el(node, 'div', fn.name + '  ' + change(fn), 'range')
    })
}
/**
 * Summarize the line counts of a file, or mark it as binary.
 * @param f - Changed file.
 * @returns Added and removed lines, or a binary label.
 */
function lineCounts(f: ChangedFile) {
  return f.binary ? 'binary' : '+' + fmt(f.added) + ' −' + fmt(f.deleted)
}
/**
 * Render one changed path with its complexity and line ranges.
 * @param row - Paged row receiving the file.
 * @param f - Changed file.
 * @param view - Commit, size mode and complexity formatter.
 */
function fileChange(row: HTMLElement, f: ChangedFile, view: FileView) {
  const d = el(row, 'section', '', 'fileChange')
  if (view.large) mapAction(d, view.commit, f)
  el(d, 'p', lineCounts(f) + '   ' + f.path, 'mono')
  complexityRange(d, f, view.change)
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
}
/**
 * Check a file against the chosen folder.
 * @param f - Changed file.
 * @param folder - Chosen folder, empty for any.
 * @returns Whether the file belongs to the folder scope.
 */
const inFolder = (f: ChangedFile, folder: string) =>
  !folder || folder === f.folder
/**
 * Check a file path against the search term.
 * @param f - Changed file.
 * @param term - Lowercase search term, empty for any.
 * @returns Whether the path contains the term.
 */
const named = (f: ChangedFile, term: string) =>
  !term || f.path.toLowerCase().includes(term)
/**
 * Preserve repository order by default and sort only a filtered copy.
 * @param files - Changed files in repository order.
 * @param query - Folder, search term and sort position chosen by the user.
 * @returns File changes in the order selected by the user.
 */
function matchingFiles(files: ChangedFile[], query: Query) {
  const { folder, term, order } = query
  const active = [folder, term, order].some(Boolean)
  const matching = active
    ? files.filter((f) => inFolder(f, folder) && named(f, term))
    : files
  const sorter = sorters.get(order)
  if (sorter) matching.sort(sorter)
  return matching
}
/**
 * Summarize how many files match and within which folder.
 * @param count - Number of matching files.
 * @param folder - Chosen folder, empty for any.
 * @returns Status text for the file list.
 */
function matchSummary(count: number, folder: string) {
  return fmt(count) + ' matching' + (folder ? ' · ' + folder : '')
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
  alerts(parent, c)
  inventory(parent, c)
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
  const { order, all, status, list } = toolbar(root, search, large)
  /**
   * Refresh matching files and their line ranges after a filter change.
   */
  function draw() {
    const term = search.value.toLowerCase()
    const files = matchingFiles(c.files, {
      folder,
      term,
      order: order.selectedIndex,
    })
    status.textContent = matchSummary(files.length, folder)
    list.replaceChildren()
    if (files.length)
      pages(list, files, 'paths', (row, f) => {
        fileChange(row, f, { commit: c, large, change })
      })
    else if (large) el(list, 'p', 'No matching files.')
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
