/** @file Page an immutable selection without accumulating rows or repeating its query. */

import { el } from './element.js'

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
  const label = el(controls, 'label', 'Page ', 'inline')
  const jump = el(label, 'input')
  jump.type = 'number'
  jump.min = '1'
  jump.max = String(count)
  jump.setAttribute('aria-label', 'Page of ' + unit)
  label.append(' of ' + count.toLocaleString())
  label.hidden = count <= 2
  let current = 1
  /**
   * Restore invalid input and leave existing click and focus targets intact.
   */
  function submit() {
    const value = jump.valueAsNumber
    if (
      Number.isInteger(value) &&
      value >= 1 &&
      value <= count &&
      current !== value
    )
      select(value)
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
  const { size, recent = false } = paging
  if (!Number.isSafeInteger(size) || size <= 0)
    throw RangeError('Invalid page size')
  host.replaceChildren()
  host.hidden = items.length <= size
  if (host.hidden) {
    render(items.slice(), 0)
    return
  }
  const count = Math.ceil(items.length / size)
  const controls = el(host, 'div', '', 'inline pager window-controls')
  controls.setAttribute('role', 'group')
  controls.setAttribute('aria-label', unit + ' pagination')
  const status = el(controls, 'small')
  status.setAttribute('role', 'status')
  const previous = el(controls, 'button', 'Previous ' + unit)
  const next = el(controls, 'button', 'Next ' + unit)
  const setPage = pageNumber(controls, unit, count, show)
  let page = 0
  /**
   * Select a valid page, anchoring partial pages at the older end for charts.
   * @param value - Requested one-based page number.
   */
  function show(value: number) {
    page = value
    setPage(page)
    const offset =
      (page - 1) * size - (recent ? count * size - items.length : 0)
    const start = Math.max(0, offset)
    const end = Math.min(items.length, offset + size)
    previous.disabled = page === 1
    next.disabled = page === count
    status.textContent =
      (start + 1).toLocaleString() +
      '–' +
      end.toLocaleString() +
      ' of ' +
      items.length.toLocaleString() +
      ' ' +
      unit
    render(items.slice(start, end), start)
  }
  previous.onclick = () => {
    show(page - 1)
    if (previous.disabled) next.focus()
  }
  next.onclick = () => {
    show(page + 1)
    if (next.disabled) previous.focus()
  }
  show(recent ? count : 1)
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
