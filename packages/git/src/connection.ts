/** @file Bind Git process options to a directory and pin its history head. */

import { spawnSync } from 'node:child_process'
import type { GitSettings } from '@commit-fit/domain'

/**
 * Run Git and return its standard output.
 * @param args - Git arguments after the global options.
 * @param input - Optional standard input.
 * @returns Standard output bytes.
 */
export type GitRawRun = (args: string[], input?: Buffer) => Buffer
/** Run Git and return its standard output decoded as UTF-8. */
export type GitRun = (args: string[], input?: Buffer) => string

/**
 * Describe a failed Git process from its diagnostics.
 * @param stderr - Standard error bytes.
 * @returns Trimmed diagnostics, or a generic message when Git printed none.
 */
function failure(stderr: Buffer) {
  return stderr.toString().trim() || 'Git failed'
}

/**
 * Bind process options and resolve the immutable history head.
 * @param cwd - Local repository path.
 * @param options - Configured executable and limits.
 * @returns Git operations with their bound working directory.
 * @throws For process errors or an invalid HEAD.
 */
export function connection(cwd: string, options: GitSettings) {
  /**
   * Run Git with replacement objects disabled and bounded output.
   * @param args - Git argument vector.
   * @param input - Optional bytes for standard input.
   * @returns Unmodified standard output.
   * @throws If Git fails, is interrupted or exceeds the output buffer.
   */
  function gitRaw(args: string[], input?: Buffer): Buffer {
    const result = spawnSync(
      options.executable,
      ['--no-replace-objects', ...args],
      {
        cwd,
        input,
        maxBuffer: options.maxBuffer,
        windowsHide: true,
      },
    )
    if (result.error) throw result.error
    if (result.status !== 0) throw Error(failure(result.stderr))
    return result.stdout
  }
  /**
   * Decode successful Git output as UTF-8.
   * @param args - Git argument vector.
   * @param input - Optional bytes for standard input.
   * @returns Decoded standard output.
   * @throws On Git process failure.
   */
  const git = (args: string[], input?: Buffer) => gitRaw(args, input).toString()
  const head = git(['rev-parse', '--verify', 'HEAD^{commit}']).trim()

  return { head, cwd, options, git, gitRaw }
}
export type Connection = ReturnType<typeof connection>
