/** @file Compute adjacent page retention without reading or changing the DOM. */

/** How a new window joins the rows already shown. */
export type WindowMode = 'prepend' | 'append' | 'replace'

/** Half-open commit interval measured from the most recent end of the selected history. */
export interface WindowBounds {
  readonly start: number
  readonly end: number
}
/**
 * Test that every page coordinate is a whole number within its lower bound.
 * @param offset - Proposed page offset.
 * @param total - Selection length.
 * @param size - Configured page size.
 * @returns Whether the coordinates are safe integers with a usable size.
 */
function wholePage(offset: number, total: number, size: number) {
  return (
    [offset, total, size].every(Number.isSafeInteger) &&
    size >= 1 &&
    offset >= 0
  )
}
/**
 * Test that an offset starts a page inside the selection.
 * @param offset - Proposed page offset.
 * @param total - Selection length.
 * @param size - Configured page size.
 * @returns Whether the offset is page-aligned and within the selection.
 */
function alignedPage(offset: number, total: number, size: number) {
  return offset % size === 0 && offset <= Math.max(0, total - 1) && total >= 0
}
/**
 * Validate the half-open page coordinate before changing the DOM.
 * @param offset - Proposed page offset.
 * @param total - Selection length.
 * @param size - Configured page size.
 * @throws For invalid offsets, counts or sizes.
 */
function validatePage(offset: number, total: number, size: number) {
  if (!wholePage(offset, total, size) || !alignedPage(offset, total, size))
    throw RangeError('Invalid commit page')
}
/**
 * Test whether the target page ends where the retained window starts.
 * @param previous - Current half-open interval.
 * @param limit - Exclusive end of the target page.
 * @returns Whether the target page is the newer neighbor.
 */
function precedes(previous: WindowBounds, limit: number) {
  return previous.start > 0 && limit === previous.start
}
/**
 * Test whether the target page starts where the retained window ends.
 * @param previous - Current half-open interval.
 * @param offset - Target page start.
 * @returns Whether the target page is the older neighbor.
 */
function follows(previous: WindowBounds, offset: number) {
  return offset > 0 && offset === previous.end
}
/**
 * Select the neighboring page to retain, counting offsets from the most recent commit.
 * @param previous - Current half-open interval.
 * @param offset - Target page start.
 * @param total - Selection length.
 * @param size - Positive page size.
 * @returns Immutable interval and insertion direction.
 * @throws For invalid offsets, counts or window sizes.
 */
export function commitWindow(
  previous: WindowBounds,
  offset: number,
  total: number,
  size: number,
) {
  validatePage(offset, total, size)
  const limit = Math.min(total, offset + size)
  if (precedes(previous, limit))
    return {
      start: offset,
      end: Math.min(total, previous.start + size),
      limit,
      mode: 'prepend',
    } as const
  if (follows(previous, offset))
    return { start: offset - size, end: limit, limit, mode: 'append' } as const
  return { start: offset, end: limit, limit, mode: 'replace' } as const
}
