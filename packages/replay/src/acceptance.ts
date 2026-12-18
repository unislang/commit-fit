/** @file Run a reviewed acceptance command against an isolated trial snapshot. */

import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { replayPathSchema, type Files, type Task } from './manifest.js'

// The model cannot choose a command, change the check definition or access the host.
/**
 * Materialize validated paths in a temporary directory and run the cached Docker image with resource limits.
 * @param files - Trial paths and contents.
 * @param check - Operator-approved image, argument vector and timeout.
 * @returns True for a successful check and false for a test failure.
 * @throws For invalid paths, filesystem failures or an unavailable or timed-out container.
 */
export function acceptance(files: Files, check: NonNullable<Task['check']>) {
  const dir = mkdtempSync(join(tmpdir(), 'commit-fit-trial-'))
  const name = 'commit-fit-' + randomUUID()
  try {
    for (const [path, source] of files) {
      const target = join(dir, replayPathSchema.parse(path))
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, source, { flag: 'wx' })
    }
    const run = spawnSync(
      'docker',
      [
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
      ],
      { timeout: check.timeoutMs, stdio: 'ignore', windowsHide: true },
    )
    if (run.error) {
      spawnSync('docker', ['rm', '-f', name], {
        timeout: 10000,
        stdio: 'ignore',
        windowsHide: true,
      })
      throw run.error
    }
    if (run.status === null || run.status >= 125)
      throw Error(
        'Docker check unavailable. Verify the engine, cached image and command.',
      )
    return run.status === 0
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
