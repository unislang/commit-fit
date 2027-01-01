/** @file Narrow unknown values before the workspace tools read their properties. */

/**
 * Tell an object from null and from primitive values.
 * @param value - Candidate value.
 * @returns Whether the value can carry properties.
 */
export function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}
