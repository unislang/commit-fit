/** @file Decode Git counters and length-prefixed object batches without losing literal path characters. */

/**
 * Decode one NUL-delimited record produced with rename detection disabled.
 * @param row - Raw record without its terminator.
 * @returns Path, added and deleted counts and a binary flag.
 * @throws On missing paths or invalid counters.
 */
export function numstat(row: string) {
  const [added, deleted, ...parts] = row.split('\t')
  const path = parts.join('\t')
  if (!path) throw Error('Missing Git file path')
  if (added === '-' && deleted === '-')
    return { path, added: 0, deleted: 0, binary: true }
  return { path, added: count(added), deleted: count(deleted), binary: false }
}
/**
 * Validate a decimal Git counter before using it for arithmetic.
 * @param value - Raw counter text.
 * @returns A safe nonnegative integer.
 * @throws If the text is missing, malformed or exceeds safe precision.
 */
function count(value: string | undefined) {
  if (!value || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw Error('Invalid Git count')
  return Number(value)
}
/**
 * Read a batch header while preserving the missing-object sentinel.
 * @param header - Single Git object header.
 * @returns Declared byte count or undefined for a missing side.
 * @throws On a malformed header.
 */
function sizeOf(header: string) {
  if (header.endsWith(' missing')) return undefined
  const match = /^[0-9a-f]+ (?:blob|tree|commit|tag) (\d+)$/.exec(header)
  return count(match?.[1])
}
/**
 * Verify that Git reported a size for every batch request.
 * @param data - Batch-check output.
 * @param expected - Number of requested revisions.
 * @returns Object sizes in request order with zero for missing sides.
 * @throws On incomplete or malformed responses.
 */
export function batchSizes(data: Buffer, expected: number) {
  const rows = data.toString().split('\n')
  if (rows.pop() !== '' || rows.length !== expected)
    throw Error('Incomplete Git size batch')
  return rows.map((header) => sizeOf(header) ?? 0)
}
/**
 * Decode corresponding revisions using byte lengths before UTF-8 conversion.
 * @param bytes - Batch output buffer.
 * @param paths - Ordered requested paths.
 * @param hasParent - Whether each path includes an original revision.
 * @returns Source pairs keyed by path.
 * @throws If output is malformed, truncated or has extra objects.
 */
export function sourcePairs(
  bytes: Buffer,
  paths: readonly string[],
  hasParent: boolean,
) {
  let offset = 0
  /**
   * Consume exactly one record at the byte cursor.
   * @returns Source text or an empty string for a missing revision.
   * @throws If the record is malformed or lacks its terminating newline.
   */
  function next() {
    const end = bytes.indexOf(10, offset)
    if (end < 0) throw Error('Incomplete Git object header')
    const header = bytes.toString('utf8', offset, end)
    offset = end + 1
    const size = sizeOf(header)
    if (size === undefined) return ''
    const stop = offset + size
    if (bytes[stop] !== 10) throw Error('Incomplete Git object body')
    const source = bytes.toString('utf8', offset, stop)
    offset = stop + 1
    return source
  }
  const pairs = new Map(
    paths.map((path) => [
      path,
      { before: hasParent ? next() : '', after: next() },
    ]),
  )
  if (offset !== bytes.length) throw Error('Unexpected Git batch output')
  return pairs
}
