/** @file Fit conventional commit titles into the 72-unit subject convention. */

/**
 * Shorten a description, preserving its last words where possible.
 * @param description - Normalized subject longer than the available width.
 * @param available - Units left after the heading.
 * @returns A visibly abbreviated description with intact UTF-16 pairs.
 */
function abbreviate(description: string, available: number) {
  const suffix = description
    .slice(-Math.floor(available / 3))
    .replace(/^\S*\s?/, '')
  const separator = suffix ? ' … ' : '…'
  const first = description.slice(
    0,
    available - suffix.length - separator.length,
  )
  const boundary = first.lastIndexOf(' ')
  if (boundary > 0) return first.slice(0, boundary) + separator + suffix
  return (
    description
      .slice(0, available - 1)
      .replace(/[\uD800-\uDBFF]$/, '')
      .trimEnd() + '…'
  )
}

/**
 * Fit a title into the 72-unit convention, preserving its last words where possible.
 * @param heading - Conventional type, scope, marker and separator.
 * @param description - Nonempty normalized subject without its prefix.
 * @returns An unmodified short title or a visibly abbreviated one with intact UTF-16 pairs.
 */
export function fitTitle(heading: string, description: string) {
  const available = 72 - heading.length
  if (description.length <= available) return heading + description
  return heading + abbreviate(description, available)
}
