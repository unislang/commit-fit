/** @file Page an immutable selection without accumulating rows or repeating its query. */

import { text } from './locale.js'
import { el } from './element.js'

/**
 * Reject invalid or repeated jumps.
 * @param value - Requested page.
 * @param current - Displayed page.
 * @param count - Maximum page.
 * @returns Whether the page should change.
 */
function validPage(value: number, current: number, count: number) {
  return value !== current && existingPage(value, count)
}
/**
 * Recognize a whole page number within the available pages.
 * @param value - Requested page.
 * @param count - Maximum page.
 * @returns Whether the page exists.
 */
function existingPage(value: number, count: number) {
  return Number.isInteger(value) && value >= 1 && value <= count
}
/**
 * Accept direct jumps without re-rendering when Enter is followed by blur.
 * @param controls - Parent of the labeled number field.
 * @param unit - Name of the data collection.
 * @param count - Total page count.
 * @param select - Navigate to a valid one-based page.
 * @returns A setter to reflect navigation from adjacent buttons.
 */
export function pageNumber(
  controls: HTMLElement,
  unit: string,
  count: number,
  select: (page: number) => void,
) {
  const label = el(controls, 'label', text('page'), 'inline')
  const jump = el(label, 'input')
  jump.type = 'number'
  jump.min = '1'
  jump.max = String(count)
  jump.setAttribute('aria-label', text('pageOf', { unit }))
  label.append(` ${text('ofPages', { count })}`)
  label.hidden = count <= 2
  let current = 1
  /**
   * Restore invalid input and leave existing click and focus targets intact.
   */
  function submit() {
    const value = jump.valueAsNumber
    if (validPage(value, current, count)) select(value)
    else jump.value = String(current)
  }
  jump.onchange = submit
  jump.onkeydown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      submit()
    }
  }
  return (value: number) => {
    current = value
    jump.value = String(value)
  }
}

/**
 * Append a labeled pager outside the region it updates.
 * @param host - Container for the controls.
 * @param unit - Collection being paged.
 * @returns Control handles.
 */
function pagerControls(host: HTMLElement, unit: string) {
  const controls = el(host, 'div', '', 'inline pager window-controls')
  controls.setAttribute('role', 'group')
  controls.setAttribute('aria-label', text('pagination', { unit }))
  const status = el(controls, 'small')
  status.setAttribute('role', 'status')
  const previous = el(controls, 'button', text('prevPage', { unit }))
  const next = el(controls, 'button', text('nextPage', { unit }))

  return { controls, previous, next, status }
}
/**
 * Keep page controls and focus aligned with the visible interval.
 * @param handles - Mounted controls.
 * @param unit - Collection being paged.
 * @param count - Number of pages.
 * @param display - Render one page and return its displayed range.
 * @returns Page navigation callback.
 */
function bindPager(
  handles: ReturnType<typeof pagerControls>,
  unit: string,
  count: number,
  display: (page: number) => { first: number; last: number; total: number },
) {
  const { controls, previous, next, status } = handles
  const setPage = pageNumber(controls, unit, count, show)
  let page = 0
  /**
   * Select a valid page, anchoring partial pages at the older end for charts.
   * @param value - Requested one-based page number.
   */
  function show(value: number) {
    page = value
    setPage(page)
    previous.disabled = page === 1
    next.disabled = page === count
    status.textContent = text('pageRange', { ...display(page), unit })
  }
  previous.onclick = () => {
    show(page - 1)
    if (previous.disabled) next.focus()
  }
  next.onclick = () => {
    show(page + 1)
    if (next.disabled) previous.focus()
  }

  return show
}
/**
 * Bind a page cursor to one filtered, ordered snapshot. A fresh binding resets it.
 * @param host - Dedicated controls region, outside the content it replaces.
 * @param items - All matching references in display order.
 * @param unit - Name distinguishing this pager from adjacent lists.
 * @param paging - Page size and optional alignment to the most recent values.
 * @param render - Replace the visible rows using a slice and its absolute offset.
 * @throws If the page size is not a positive safe integer.
 */
export function paginate<T>(
  host: HTMLElement,
  items: readonly T[],
  unit: string,
  paging: { size: number; recent?: boolean },
  render: (rows: T[], offset: number) => void,
) {
  const { size } = paging
  requireSize(size)
  host.replaceChildren()
  host.hidden = items.length <= size
  if (host.hidden) {
    render(items.slice(), 0)
    return
  }
  const count = Math.ceil(items.length / size)
  const { shift, first } = anchor(paging, count, items.length)
  const show = bindPager(pagerControls(host, unit), unit, count, (page) => {
    const offset = (page - 1) * size - shift
    const start = Math.max(0, offset)
    const end = Math.min(items.length, offset + size)

    render(items.slice(start, end), start)
    return { first: start + 1, last: end, total: items.length }
  })
  show(first)
}
/**
 * Choose the opening page and where a partial page falls.
 * @param paging - Page size and optional alignment to the most recent values.
 * @param count - Number of pages.
 * @param total - Number of matching items.
 * @returns Rows missing from the oldest page and the page shown first.
 */
function anchor(
  paging: { size: number; recent?: boolean },
  count: number,
  total: number,
) {
  if (!paging.recent) return { shift: 0, first: 1 }
  // Recent alignment leaves the partial page at the older end.
  return { shift: count * paging.size - total, first: count }
}
/**
 * Reject page sizes that cannot divide a selection.
 * @param size - Requested rows per page.
 * @throws If the page size is not a positive safe integer.
 */
function requireSize(size: number) {
  if (!Number.isSafeInteger(size) || size <= 0)
    throw RangeError('Invalid page size')
}

/**
 * Append a small list directly or isolate a longer one behind a page cursor.
 * @param root - Parent of the controls and content.
 * @param items - Matching items.
 * @param unit - Visible name for this list.
 * @param render - Append one item to the current container.
 */
export function pages<T>(
  root: HTMLElement,
  items: readonly T[],
  unit: string,
  render: (row: HTMLElement, item: T) => void,
) {
  if (items.length <= 20) {
    for (const item of items) render(root, item)
    return
  }
  const controls = el(root, 'div')
  const list = el(root, 'div')
  paginate(controls, items, unit, { size: 20 }, (rows) => {
    list.replaceChildren()
    for (const item of rows) render(list, item)
  })
}
