/** @file Share an analyzed feature commit between reconciliation and verification suites. */

import { analyze } from '@commit-fit/analysis'

/**
 * Analyze a feature commit that adds three lines to one source file and deletes one.
 * @param email - Author address as recorded by Git.
 * @returns The analyzed commit `c1`, dated 2 January 2026.
 */
export function featureCommit(email: string) {
  return analyze({
    ...{ id: 'c1', parents: [], name: 'A', email },
    ...{ date: '2026-01-02T00:00:00+00:00', subject: 'feat: add' },
    message: '',
    diff: '',
    files: [{ path: 'src/a.ts', added: 3, deleted: 1, binary: false }],
  })
}
