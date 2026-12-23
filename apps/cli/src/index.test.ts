/** @file Test CLI behavior on real local repositories and a loopback review service. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'
import { ok as assertFixture } from 'node:assert/strict'

describe('index.ts', () => {
  vi.doMock('node:fs', () => ({
    readFileSync: vi.fn(() =>
      JSON.stringify({ version: '1.0.0', description: 'fixture' }),
    ),
    existsSync: vi.fn(() => false),
  }))

  afterAll(() => {
    vi.doUnmock('node:fs')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('parseAsync', () => {
    it('should sanitize failures on stderr', async (t) => {
      const argv = process.argv
      const code = process.exitCode
      t.onTestFinished(() => {
        process.argv = argv
        process.exitCode = code
      })
      process.argv = ['node', 'commit-fit', 'scan', '--fail-on', 'unknown']
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      await import('./index.js')
      expect(error).toHaveBeenCalledExactlyOnceWith('Choose medium or high')
      expect(process.exitCode).toBe(1)
      vi.resetModules()
      const { Command } = await import('commander')
      vi.spyOn(Command.prototype, 'parseAsync').mockRejectedValue('unexpected')
      await import('./index.js')
      expect(error).toHaveBeenCalledTimes(2)
      expect(error).toHaveBeenCalledWith('Unexpected failure')
    })
    it('should route Commander argument errors through the diagnostic sink', async () => {
      vi.resetModules()
      const { Command } = await import('commander')
      const parse = vi
        .spyOn(Command.prototype, 'parseAsync')
        .mockResolvedValue(new Command())
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      await import('./index.js')
      const root = parse.mock.contexts[0]
      assertFixture(root instanceof Command, 'Missing CLI root')
      expect(() =>
        root.exitOverride().parse(['--invalid-option'], { from: 'user' }),
      ).toThrow('unknown option')
      expect(error).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('--invalid-option'),
      )
    })
  })

  describe('config', () => {
    it('should print editable defaults without exposing secrets', async (t) => {
      const old = process.argv
      t.onTestFinished(() => {
        process.argv = old
        vi.unstubAllEnvs()
      })
      vi.stubEnv('COMMIT_FIT_KEY', 'never-print-this')
      vi.resetModules()
      process.argv = ['node', 'commit-fit', 'config']
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      await import('./index.js')
      expect(log).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('ollama'),
      )
      expect(JSON.stringify(log.mock.calls)).not.toContain('never-print-this')
    })
  })
})
