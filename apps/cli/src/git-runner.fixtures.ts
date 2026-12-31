/** @file Share a Git runner bound to one directory between command-line integration suites. */

import { execFileSync } from 'node:child_process'

/**
 * Bind Git to one working directory.
 * @param cwd - Directory in which every command runs.
 * @returns Runner that takes Git arguments, returns trimmed output and throws on Git failure.
 */
export function gitIn(cwd: string) {
  return (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}
