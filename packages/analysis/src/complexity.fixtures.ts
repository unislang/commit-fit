/** @file Share the analyzed commit that the complexity tests measure. */

import { analyze } from './analyze-commit.js'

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
    files: paths.map((path) => ({
      path,
      added: 1,
      deleted: 1,
      binary: false,
    })),
  })
}
