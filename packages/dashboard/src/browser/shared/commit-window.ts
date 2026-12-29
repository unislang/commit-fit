/** @file Compute adjacent page retention without reading or changing the DOM. */

/** How a new window joins the rows already shown. */
export type WindowMode = 'prepend' | 'append' | 'replace'

/** Half-open commit interval measured from the most recent end of the selected history. */
export interface WindowBounds {
  readonly start: number
  readonly end: number
}
/**
 * Validate the half-open page coordinate before changing the DOM.
 * @param offset - Proposed page offset.
 * @param total - Selection length.
 * @param size - Configured page size.
 * @throws For invalid offsets, counts or sizes.
 */
function validatePage(offset: number, total: number, size: number) {
  if (
    ![offset, total, size].every(Number.isSafeInteger) ||
    size < 1 ||
    offset < 0 ||
    offset % size !== 0 ||
    offset > Math.max(0, total - 1) ||
    total < 0
  )
    throw RangeError('Invalid commit page')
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
  if (previous.start > 0 && limit === previous.start)
    return {
      start: offset,
      end: Math.min(total, previous.start + size),
      limit,
      mode: 'prepend',
    } as const
  if (offset > 0 && offset === previous.end)
    return { start: offset - size, end: limit, limit, mode: 'append' } as const
  return { start: offset, end: limit, limit, mode: 'replace' } as const
}
