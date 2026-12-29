/** @file Fit conventional commit titles into the 72-unit subject convention. */

/**
 * Fit a title into the 72-unit convention, preserving its last words where possible.
 * @param heading - Conventional type, scope, marker and separator.
 * @param description - Nonempty normalized subject without its prefix.
 * @returns An unmodified short title or a visibly abbreviated one with intact UTF-16 pairs.
 */
export function fitTitle(heading: string, description: string) {
  const available = 72 - heading.length
  if (description.length <= available) return heading + description
  const suffix = description
    .slice(-Math.floor(available / 3))
    .replace(/^\S*\s?/, '')
  const separator = suffix ? ' … ' : '…'
  const first = description.slice(
    0,
    available - suffix.length - separator.length,
  )
  const boundary = first.lastIndexOf(' ')
  if (boundary > 0)
    return heading + first.slice(0, boundary) + separator + suffix
  return (
    heading +
    description
      .slice(0, available - 1)
      .replace(/[\uD800-\uDBFF]$/, '')
      .trimEnd() +
    '…'
  )
}
