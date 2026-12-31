/** @file Build reproducible diff arguments and stream a patch line by line. */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { Patch } from '@commit-fit/domain'
import type { Connection } from './connection.js'

/**
 * Construct reproducible root or first-parent diff arguments.
 * @param id - Commit object ID.
 * @param parents - Parent IDs in Git order.
 * @returns Shared arguments for statistics and patches.
 */
export function diffArgs(id: string, parents: string[]) {
  return [
    'diff-tree',
    '--no-commit-id',
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--no-color',
    '--root',
    '-r',
    ...parents.slice(0, 1),
    id,
  ]
}
/**
 * Prepare first-parent patch context.
 * @param patch - Revision and parents.
 * @param context - Number of unchanged lines.
 * @returns Git patch arguments.
 */
function patchArgs(patch: Pick<Patch, 'id' | 'parents'>, context: number) {
  return [...diffArgs(patch.id, patch.parents), '-p', '-U' + String(context)]
}
/**
 * Retain the start of a process's diagnostics without unbounded growth.
 * @param child - Running Git process.
 * @returns Reader of the trimmed diagnostics collected so far.
 */
function diagnostics(child: ChildProcessWithoutNullStreams) {
  let error = ''
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    if (error.length < 4096) error += chunk
  })
  return () => error.trim()
}
/**
 * Pass each output line to the consumer and stop Git when the consumer fails.
 * @param child - Running Git process.
 * @param accept - Consumer of each decoded line.
 * @returns A promise resolving once output ends.
 * @throws If reading or the line consumer fails.
 */
async function forward(
  child: ChildProcessWithoutNullStreams,
  accept: (line: string) => void,
) {
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  try {
    for await (const line of lines) accept(line)
  } catch (error) {
    child.kill()
    throw error
  }
}
/**
 * Require a successful exit after all output was consumed.
 * @param closed - Exit status of the Git process.
 * @param stderr - Reader of the collected diagnostics.
 * @returns A promise resolving after a successful exit.
 * @throws With Git's diagnostics when the process failed.
 */
async function succeed(closed: Promise<number | null>, stderr: () => string) {
  const status = await closed
  if (status !== 0) throw Error(stderr() || 'Patch read failed')
}
/**
 * Read the patch line by line without retaining it in memory.
 * @param ctx - Pinned Git connection.
 * @param patch - Revision ID and parents.
 * @param accept - Consumer of each decoded line.
 * @returns A promise resolving after successful process exit.
 * @throws If Git or the line consumer fails.
 */
export async function streamDiff(
  ctx: Connection,
  patch: Pick<Patch, 'id' | 'parents' | 'diffUnavailable'>,
  accept: (line: string) => void,
) {
  if (patch.diffUnavailable) return
  const { cwd, options } = ctx
  const args = patchArgs(patch, options.context)
  const child = spawn(options.executable, ['--no-replace-objects', ...args], {
    cwd,
    windowsHide: true,
  })
  child.stdin.end()
  const closed = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject)
    child.on('close', resolve)
  })
  const stderr = diagnostics(child)
  await forward(child, accept)
  await succeed(closed, stderr)
}
