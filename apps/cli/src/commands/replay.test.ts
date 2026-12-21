/** @file Test replay authorization and option handling. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { Command } from 'commander'

describe('replay.ts', async () => {
  vi.doMock('../report-store.js', () => ({ save: vi.fn() }))

  vi.doMock('@commit-fit/replay', () => ({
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

  const { registerReplay } = await import('./replay.js')

  const { save } = await import('../report-store.js')

  afterAll(() => {
    vi.doUnmock('../report-store.js')
    vi.doUnmock('@commit-fit/replay')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('registerReplay', () => {
    it('should require a model and publishes failed comparisons with a nonzero exit', async (t) => {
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
      expect(save).toHaveBeenCalledTimes(2)
      expect(save).toHaveBeenCalledWith(
        '.commit-fit',
        'replay.json',
        expect.any(String),
      )
    })
  })
})
