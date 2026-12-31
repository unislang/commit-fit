/** @file Run a reviewed acceptance command against an isolated trial snapshot. */

import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { replayPathSchema, type Files, type TaskCheck } from './manifest.js'

/**
 * Write validated trial paths below a directory without replacing any file.
 * @param dir - Empty temporary directory.
 * @param files - Trial paths and contents.
 * @throws For invalid paths or filesystem failures.
 */
function materialize(dir: string, files: Files) {
  for (const [path, source] of files) {
    const target = join(dir, replayPathSchema.parse(path))
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, source, { flag: 'wx' })
  }
}
/**
 * Build the isolated, resource-limited Docker invocation for a check.
 * @param name - Unique container name.
 * @param dir - Host directory mounted read-only as the work directory.
 * @param check - Operator-approved image and argument vector.
 * @returns Docker arguments.
 */
function containerArgs(name: string, dir: string, check: TaskCheck) {
  return [
    'run',
    '--rm',
    '--name',
    name,
    '--pull=never',
    '--network=none',
    '--read-only',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--pids-limit=128',
    '--memory=512m',
    '--cpus=1',
    '--tmpfs=/tmp:rw,noexec,size=64m',
    '--mount',
    'type=bind,source=' + dir + ',target=/work,readonly',
    '--workdir=/work',
    check.image,
    ...check.argv,
  ]
}
/**
 * Interpret the exit status of a container that ran to completion.
 * @param status - Exit status, or null when the process was killed.
 * @returns True for a successful check and false for a test failure.
 * @throws When Docker itself could not run the command.
 */
function verdict(status: number | null) {
  if (status === null || status >= 125)
    throw Error(
      'Docker check unavailable. Verify the engine, cached image and command.',
    )
  return status === 0
}
/**
 * Run the check container and remove it when the process failed or timed out.
 * @param name - Unique container name.
 * @param dir - Host directory holding the trial files.
 * @param check - Operator-approved image, argument vector and timeout.
 * @returns True for a successful check and false for a test failure.
 * @throws For an unavailable or timed-out container.
 */
function runCheck(name: string, dir: string, check: TaskCheck) {
  const run = spawnSync('docker', containerArgs(name, dir, check), {
    timeout: check.timeoutMs,
    stdio: 'ignore',
    windowsHide: true,
  })
  if (run.error) {
    spawnSync('docker', ['rm', '-f', name], {
      timeout: 10000,
      stdio: 'ignore',
      windowsHide: true,
    })
    throw run.error
  }
  return verdict(run.status)
}
// The model cannot choose a command, change the check definition or access the host.
/**
 * Materialize validated paths in a temporary directory and run the cached Docker image with resource limits.
 * @param files - Trial paths and contents.
 * @param check - Operator-approved image, argument vector and timeout.
 * @returns True for a successful check and false for a test failure.
 * @throws For invalid paths, filesystem failures or an unavailable or timed-out container.
 */
export function acceptance(files: Files, check: TaskCheck) {
  const dir = mkdtempSync(join(tmpdir(), 'commit-fit-trial-'))
  const name = 'commit-fit-' + randomUUID()
  try {
    materialize(dir, files)
    return runCheck(name, dir, check)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
