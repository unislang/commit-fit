/** @file Share temporary directories between command-line suites. */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Part of a test context that schedules cleanup after the case. */
export interface Disposer {
  onTestFinished: (cleanup: () => void) => void
}

/**
 * Create a temporary directory and remove it when the test finishes.
 * @param t - Test context that schedules the cleanup.
 * @param prefix - Leading characters of the directory name.
 * @returns Absolute path of the new directory.
 * @throws If the directory cannot be created.
 */
export function scratch(t: Disposer, prefix: string) {
  const directory = mkdtempSync(join(tmpdir(), prefix))
  t.onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true })
  })
  return directory
}
