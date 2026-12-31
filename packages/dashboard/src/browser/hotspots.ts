/** @file Page and search high-activity areas while preserving full path access. */

export type Group = [string, { flags: number; total: number }]
const pageSize = 6

// Keep both ends of a long name so extensions and nearby folders stay visible.
/**
 * Shorten a label by Unicode code point while preserving both ends.
 * @param value - Full area label or path.
 * @returns Compact label for narrow rows.
 */
export function compact(value: string) {
  const characters = Array.from(value)
  return characters.length <= 37
    ? value
    : characters.slice(0, 15).join('') + '…' + characters.slice(-19).join('')
}

type RowView = {
  maximum: number
  expanded: boolean
  select: (value: string) => void
}

/**
 * Describe the visible slice of the matching hotspots.
 * @param start - Zero-based index of the first visible hotspot.
 * @param end - Index after the last visible hotspot.
 * @param total - Matching hotspot count.
 * @returns Status text.
 */
function range(start: number, end: number, total: number) {
  return total
    ? `${String(start + 1)}–${String(end)} of ${String(total)} hotspots`
    : 'No matching hotspots'
}

/**
 * Scale bars against the highest-ranked hotspot.
 * @param ranked - Matching hotspots in rank order.
 * @returns Largest flagged count, or one when nothing is flagged.
 */
function peak(ranked: readonly Group[]) {
  return ranked[0]?.[1].flags || 1
}

/**
 * Create the column captions.
 * @returns Heading row.
 */
function heading() {
  const head = document.createElement('div')
  head.className = 'hot head'
  for (const [element, text] of [
    ['p', 'Name'],
    ['i', ''],
    ['span', 'Flagged'],
    ['span', 'Commits'],
    ['span', ''],
  ] as const) {
    const label = document.createElement(element)
    label.textContent = text
    head.append(label)
  }
  return head
}

/**
 * Show a compact leaf name above its compact parent folder.
 * @param label - Empty name cell.
 * @param name - Full area label or path.
 */
function abbreviate(label: HTMLElement, name: string) {
  label.className = 'short'
  const split = name.lastIndexOf('/')
  const leaf = document.createElement('b')
  leaf.textContent = compact(name.slice(split + 1))
  label.append(leaf)
  if (split < 0) return
  const parent = document.createElement('small')
  parent.textContent = compact(name.slice(0, split))
  label.append(parent)
}

/**
 * Create a name cell holding the full or the abbreviated path.
 * @param name - Full area label or path.
 * @param expanded - Whether full paths are requested.
 * @returns Name cell.
 */
function nameCell(name: string, expanded: boolean) {
  const label = document.createElement('p')
  if (expanded) {
    label.textContent = name
    label.className = 'full'
  } else abbreviate(label, name)
  return label
}

/**
 * Create an element holding one text value.
 * @param tag - Element name.
 * @param text - Displayed value.
 * @returns Populated element.
 */
function cell(tag: 'b' | 'span' | 'button', text: string) {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

/**
 * Create one ranked row with a proportional bar and a filter action.
 * @param group - Area label with its flagged and total counts.
 * @param view - Bar scale, path display and selection handler.
 * @returns Hotspot row.
 */
function hotspotRow(group: Group, view: RowView) {
  const [name, { flags, total }] = group
  const row = document.createElement('div')
  row.className = 'hot'
  const track = document.createElement('i')
  const bar = document.createElement('i')
  bar.style.width = String((100 * flags) / view.maximum) + '%'
  track.append(bar)
  const action = cell('button', 'Filter')
  action.setAttribute(
    'aria-label',
    `Filter by ${name}, ${String(flags)} flagged out of ${String(total)} commits`,
  )
  action.onclick = () => {
    view.select(name)
  }
  row.append(
    nameCell(name, view.expanded),
    track,
    cell('b', flags.toLocaleString()),
    cell('span', total.toLocaleString()),
    action,
  )
  return row
}

/**
 * Bind search, paging and expansion to a ranked hotspot list.
 * @param controls - Result, status, navigation, search and path display elements.
 * @param select - Handler receiving the original label.
 * @returns An updater for new group counts.
 */
export function hotspotList(
  controls: {
    container: HTMLElement
    status: HTMLElement
    prev: HTMLButtonElement
    next: HTMLButtonElement
    find: HTMLInputElement
    expand: HTMLInputElement
  },
  select: (value: string) => void,
) {
  const { container, status, prev, next, find, expand } = controls
  let items: Group[] = []
  let page = 0
  /**
   * Update the current page and accessible navigation state.
   */
  function draw() {
    container.replaceChildren()
    const term = find.value.trim().toLowerCase()
    const filtered = items.filter(([name]) => name.toLowerCase().includes(term))
    const start = page * pageSize
    const end = Math.min(start + pageSize, filtered.length)
    prev.disabled = page === 0
    next.disabled = end === filtered.length
    status.textContent = range(start, end, filtered.length)
    if (!filtered.length) return
    const view = { maximum: peak(filtered), expanded: expand.checked, select }
    container.append(
      heading(),
      ...filtered.slice(start, end).map((group) => hotspotRow(group, view)),
    )
  }
  prev.onclick = () => {
    page--
    draw()
    if (prev.disabled) next.focus()
  }
  next.onclick = () => {
    page++
    draw()
    if (next.disabled) prev.focus()
  }
  find.oninput = () => {
    page = 0
    draw()
  }
  expand.onchange = draw
  /**
   * Rank a copy by flagged count, total changes and name before paging.
   * @param groups - Groups in the caller’s original order.
   */
  const updateGroups = (groups: readonly Group[]) => {
    items = [...groups].sort(
      ([a, x], [b, y]) =>
        y.flags - x.flags || y.total - x.total || a.localeCompare(b),
    )
    page = 0
    draw()
  }
  return updateGroups
}
