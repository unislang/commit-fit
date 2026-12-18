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

/**
 * Bind search, paging and expansion to a ranked hotspot list.
 * @param container - Results container.
 * @param status - Live page status.
 * @param prev - Previous page control.
 * @param next - Next page control.
 * @param find - Search input.
 * @param expand - Full-label toggle.
 * @param select - Handler receiving the original label.
 * @returns An updater for new group counts.
 */
export function hotspotList(
  container: HTMLElement,
  status: HTMLElement,
  prev: HTMLButtonElement,
  next: HTMLButtonElement,
  find: HTMLInputElement,
  expand: HTMLInputElement,
  select: (value: string) => void,
) {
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
    const maximum = filtered[0]?.[1].flags || 1
    prev.disabled = page === 0
    next.disabled = end === filtered.length
    status.textContent = filtered.length
      ? `${String(start + 1)}–${String(end)} of ${String(filtered.length)} hotspots`
      : 'No matching hotspots'
    if (!filtered.length) return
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
    container.append(head)
    for (const [name, { flags, total }] of filtered.slice(start, end)) {
      const row = document.createElement('div')
      row.className = 'hot'
      const label = document.createElement('p')
      if (expand.checked) {
        label.textContent = name
        label.className = 'full'
      } else {
        label.className = 'short'
        const split = name.lastIndexOf('/')
        const leaf = document.createElement('b')
        leaf.textContent = compact(name.slice(split + 1))
        label.append(leaf)
        if (split >= 0) {
          const parent = document.createElement('small')
          parent.textContent = compact(name.slice(0, split))
          label.append(parent)
        }
      }
      const track = document.createElement('i')
      const bar = document.createElement('i')
      bar.style.width = String((100 * flags) / maximum) + '%'
      track.append(bar)
      const flagged = document.createElement('b')
      flagged.textContent = flags.toLocaleString()
      const count = document.createElement('span')
      count.textContent = total.toLocaleString()
      const action = document.createElement('button')
      action.textContent = 'Filter'
      action.setAttribute(
        'aria-label',
        `Filter by ${name}, ${String(flags)} flagged out of ${String(total)} commits`,
      )
      action.onclick = () => {
        select(name)
      }
      row.append(label, track, flagged, count, action)
      container.append(row)
    }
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
