/** @file Test replay authorization and option handling. */

import { test, expect, vi } from 'vitest'
import { Command } from 'commander'
import { registerReplay } from './replay.js'
import { save } from '../report-store.js'
vi.mock('../report-store.js', () => ({ save: vi.fn() }))
vi.mock('@commit-fit/replay', () => ({
  /**
   * Capture whether the CLI authorized the trial check.
   * @param _repo - Fixture repository.
   * @param _file - Manifest path.
   * @param _settings - Workspace options.
   * @param _options - Resolved profile.
   * @param allowed - Docker opt-in.
   * @returns Simulated replay result.
   */
  replay: (
    _repo: string,
    _file: string,
    _settings: unknown,
    _options: unknown,
    allowed: boolean,
  ) =>
    Promise.resolve({
      results: [
        { id: 't', trials: [{ acceptance: Number(allowed) }], summary: [] },
      ],
    }),
}))
test('requires a model and publishes failed comparisons with a nonzero exit', async (t) => {
  const before = process.exitCode
  t.onTestFinished(() => {
    process.exitCode = before
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'table').mockImplementation(() => {})
  /**
   * Parse a replay invocation.
   * @param args - CLI arguments.
   * @returns Command completion promise.
   */
  function run(...args: string[]) {
    const cli = new Command()
    registerReplay(cli)
    return cli.parseAsync(['replay', 'experiment.json', ...args], {
      from: 'user',
    })
  }
  await expect(run('--provider', 'offline')).rejects.toThrow('tool-capable')
  await run('--provider', 'ollama', '--model', 'x', '--allow-docker')
  expect(process.exitCode).toBe(before)
  await run('--provider', 'ollama', '--model', 'x')
  expect(process.exitCode).toBe(2)
  expect(save).toHaveBeenCalledWith(
    '.commit-fit',
    'replay.json',
    expect.any(String),
  )
})
