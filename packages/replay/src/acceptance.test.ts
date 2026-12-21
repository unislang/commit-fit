/** @file Test replay path confinement and Docker check outcomes. */

import {
  afterAll,
  describe,
  beforeEach,
  afterEach,
  it,
  vi,
  expect,
} from 'vitest'

describe('acceptance.ts', async () => {
  const spawn = vi.fn()

  vi.doMock('node:child_process', () => ({ spawnSync: spawn }))

  const { acceptance } = await import('./acceptance.js')

  afterAll(() => {
    vi.doUnmock('node:child_process')
    vi.resetModules()
  })

  beforeEach(vi.clearAllMocks)

  afterEach(vi.restoreAllMocks)

  describe('acceptance', () => {
    it('should validate every trial path before writing or running Docker', () => {
      for (const path of [
        '../outside',
        '/absolute',
        'd:/absolute',
        'dir\\file',
        '.git/config',
        './file',
        ' file',
      ]) {
        expect(() =>
          acceptance(new Map([[path, 'content']]), {
            image: 'node',
            argv: ['node'],
            timeoutMs: 100,
          }),
        ).toThrow('relative Git path')
      }
      expect(spawn).toHaveBeenCalledTimes(0)
    })
    it('should isolate the check and distinguishes test failures from infrastructure errors', () => {
      /**
       * Invoke the isolated check with the fixture command.
       * @returns Whether the mocked check passes.
       * @throws For simulated infrastructure errors.
       */
      const run = () =>
        acceptance(new Map([['dir/app.js', 'source']]), {
          image: 'node:24',
          argv: ['node', 'app.js'],
          timeoutMs: 5000,
        })
      spawn
        .mockReturnValueOnce({ status: 0 })
        .mockReturnValueOnce({ status: 1 })
        .mockReturnValueOnce({ status: 125 })
        .mockReturnValueOnce({ status: null })
        .mockReturnValueOnce({ error: Error('timeout') })
      expect(run()).toBe(true)
      expect(spawn).toHaveBeenCalledExactlyOnceWith(
        'docker',
        expect.arrayContaining([
          '--network=none',
          '--read-only',
          '--pull=never',
        ]),
        expect.any(Object),
      )
      expect(run()).toBe(false)
      expect(run).toThrow('Docker')
      expect(run).toThrow('Docker')
      expect(run).toThrow('timeout')
      expect(spawn).toHaveBeenLastCalledWith(
        'docker',
        expect.arrayContaining(['rm', '-f']),
        expect.any(Object),
      )
    })
  })
})
