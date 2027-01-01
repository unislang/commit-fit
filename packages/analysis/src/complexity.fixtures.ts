/** @file Share one-line file changes, and the analyzed commit built from them, between the analysis tests. */

import { analyze } from './analyze-commit.js'

/**
 * List changed files that each add one line.
 * @param paths - Changed file paths.
 * @param deleted - Lines each file removes.
 * @returns Text file statistics in the order of the paths.
 */
export function touched(paths: readonly string[], deleted = 0) {
  return paths.map((path) => ({ path, added: 1, deleted, binary: false }))
}

/**
 * Build an analyzed commit that changes one line in each given path.
 * @param paths - Changed file paths.
 * @returns Analyzed fixture commit without complexity readings.
 */
export function changedCommit(...paths: string[]) {
  return analyze({
    name: 'Sam',
    email: 's',
    subject: 'refactor',
    message: '',
    date: 'now',
    id: 'abc',
    parents: [],
    diff: '',
    files: touched(paths, 1),
  })
}
