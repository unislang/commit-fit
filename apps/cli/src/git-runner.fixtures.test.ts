/** @file Test the Git runner fixture. */

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

describe('git-runner.fixtures.ts', async () => {
  const execFileSync = vi.fn()

  vi.doMock('node:child_process', () => ({ execFileSync }))

  const { gitIn } = await import('./git-runner.fixtures.js')

  afterAll(() => {
    vi.doUnmock('node:child_process')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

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
