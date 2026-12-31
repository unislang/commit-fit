/** @file Add up measured values for totals and averages. */

/**
 * Add a list of numbers.
 * @param values - Numbers to add.
 * @returns Their total, or zero for an empty list.
 */
export function sum(values: readonly number[]) {
  return values.reduce((total, value) => total + value, 0)
}
