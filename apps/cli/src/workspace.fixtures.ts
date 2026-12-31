/** @file Share temporary directories and Git runners between command-line integration suites. */

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Part of a test context that schedules cleanup after the case. */
interface Disposer {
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

/**
 * Bind Git to one working directory.
 * @param cwd - Directory in which every command runs.
 * @returns Runner that takes Git arguments, returns trimmed output and throws on Git failure.
 */
export function gitIn(cwd: string) {
  return (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}
