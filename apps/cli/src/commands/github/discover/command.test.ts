/** @file Test the GitHub discover subcommand. */

import { afterAll, describe, it, vi, expect } from 'vitest'
import { invoke, program, registered } from '../session.fixtures.js'

describe('command.ts', async () => {
  const discover = vi.fn()

  vi.doMock('../session.js', () => ({ discover }))

  const { registerDiscover } = await import('./command.js')

  afterAll(() => {
    vi.doUnmock('../session.js')
    vi.resetModules()
  })

  describe('registerDiscover', () => {
    it('should describe the subcommand and its organization filter', async () => {
      const { group } = await invoke(registerDiscover, 'discover')
      expect(registered(group)).toEqual([
        {
          name: 'discover',
          description: 'Save a GitHub inventory without downloading source',
          flags: ['--org <owners...>'],
        },
      ])
    })

    it('should inventory the configured organizations by default', async () => {
      const context = await invoke(registerDiscover, 'discover')
      expect(discover).toHaveBeenCalledExactlyOnceWith(context, undefined)
    })

    it('should inventory the organizations named on the command line', async () => {
      const context = await invoke(
        registerDiscover,
        'discover',
        '--org',
        'a',
        'b',
      )
      expect(discover).toHaveBeenCalledExactlyOnceWith(context, ['a', 'b'])
    })

    it('should fail when discovery fails', async () => {
      discover.mockRejectedValueOnce(Error('offline'))
      const context = program()
      registerDiscover(context)
      await expect(
        context.cli.parseAsync(['github', 'discover'], { from: 'user' }),
      ).rejects.toThrow('offline')
      expect(discover).toHaveBeenCalledExactlyOnceWith(context, undefined)
    })
  })
})
