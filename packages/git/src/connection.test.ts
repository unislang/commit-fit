/** @file Test Git process binding, output decoding and failure reporting. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { defaults } from '@commit-fit/domain'

describe('connection.ts', async () => {
  const run = vi.fn()

  vi.doMock('node:child_process', () => ({ spawnSync: run }))

  const { connection } = await import('./connection.js')

  afterAll(() => {
    vi.doUnmock('node:child_process')
    vi.resetModules()
  })

  const options = { ...defaults.git, executable: 'git-test', maxBuffer: 64 }

  /**
   * Build a synthetic process result.
   * @param stdout - Standard output text.
   * @param status - Exit status.
   * @param stderr - Standard error text.
   * @returns Completed process record.
   */
  function result(stdout: string, status = 0, stderr = '') {
    return {
      stdout: Buffer.from(stdout),
      stderr: Buffer.from(stderr),
      status,
    }
  }

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('connection', () => {
    it('should pin the trimmed head with replacement objects disabled', () => {
      run.mockReturnValue(result('abc\n'))
      const ctx = connection('/repo', options)
      expect(ctx).toMatchObject({ head: 'abc', cwd: '/repo', options })
      expect(run).toHaveBeenCalledExactlyOnceWith(
        'git-test',
        ['--no-replace-objects', 'rev-parse', '--verify', 'HEAD^{commit}'],
        { cwd: '/repo', input: undefined, maxBuffer: 64, windowsHide: true },
      )
    })
    it('should pass input bytes and return raw or decoded output', () => {
      run.mockReturnValue(result('é\n'))
      const ctx = connection('/repo', options)
      const input = Buffer.from('in')
      expect(ctx.gitRaw(['cat-file', '--batch'], input)).toEqual(
        Buffer.from('é\n'),
      )
      expect(run).toHaveBeenLastCalledWith(
        'git-test',
        ['--no-replace-objects', 'cat-file', '--batch'],
        { cwd: '/repo', input, maxBuffer: 64, windowsHide: true },
      )
      expect(ctx.git(['status'])).toBe('é\n')
      expect(run).toHaveBeenCalledTimes(3)
    })
    it('should rethrow a process error', () => {
      run.mockReturnValue({ ...result(''), error: Error('spawn failed') })
      expect(() => connection('/repo', options)).toThrow('spawn failed')
      expect(run).toHaveBeenCalledTimes(1)
    })
    it.each([
      ['  fatal: not a repository\n', 'fatal: not a repository'],
      [' \n', 'Git failed'],
    ])('should report diagnostics %j as %s', (stderr, message) => {
      run.mockReturnValue(result('', 128, stderr))
      expect(() => connection('/repo', options)).toThrow(Error(message))
      expect(run).toHaveBeenCalledTimes(1)
    })
  })
})
