/** @file Test the temporary directory and Git runner fixtures. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'

describe('workspace.fixtures.ts', async () => {
  const execFileSync = vi.fn()

  vi.doMock('node:child_process', () => ({ execFileSync }))

  const { gitIn, scratch } = await import('./workspace.fixtures.js')

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  afterAll(() => {
    vi.doUnmock('node:child_process')
  })

  describe('scratch', () => {
    it('should create a prefixed directory and remove it with the scheduled cleanup', () => {
      const cleanups: (() => void)[] = []
      const onTestFinished = vi.fn((cleanup: () => void) => {
        cleanups.push(cleanup)
      })
      const directory = scratch({ onTestFinished }, 'cf-scratch-')
      expect(directory.startsWith(tmpdir())).toBe(true)
      expect(directory).toContain('cf-scratch-')
      expect(existsSync(directory)).toBe(true)
      expect(onTestFinished).toHaveBeenCalledExactlyOnceWith(
        expect.any(Function),
      )
      expect(cleanups).toHaveLength(1)
      cleanups.forEach((cleanup) => {
        cleanup()
      })
      expect(existsSync(directory)).toBe(false)
    })
  })

  describe('gitIn', () => {
    it('should run Git in the bound directory and trim its output', () => {
      execFileSync.mockReturnValue(' abc123\n')
      expect(gitIn('/repo')('rev-parse', 'HEAD')).toBe('abc123')
      expect(execFileSync).toHaveBeenCalledExactlyOnceWith(
        'git',
        ['rev-parse', 'HEAD'],
        { cwd: '/repo', encoding: 'utf8' },
      )
    })
  })
})
