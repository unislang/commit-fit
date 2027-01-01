/** @file Test the GitHub repos subcommand. */

import { afterAll, describe, it, vi, expect } from 'vitest'
import { invoke, registered } from '../session.fixtures.js'

describe('command.ts', async () => {
  const repositories = vi.fn(() => Promise.resolve(['a/widget', 'b/widget']))
  const api = vi.fn(() => ({ repositories }))
  const connection = vi.fn(() => ({ organizations: ['configured'] }))

  vi.doMock('../session.js', () => ({ api, connection }))

  const { registerRepos } = await import('./command.js')

  afterAll(() => {
    vi.doUnmock('../session.js')
    vi.resetModules()
  })

  describe('registerRepos', () => {
    it('should describe the subcommand and its owner filter', async () => {
      vi.spyOn(console, 'log').mockImplementation(() => {})
      const { group } = await invoke(registerRepos, 'repos')
      expect(registered(group)).toEqual([
        {
          name: 'repos',
          description: 'List repositories available to the active account',
          flags: ['--org <owners...>'],
        },
      ])
    })

    it('should list the repositories of the configured owners by default', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const context = await invoke(registerRepos, 'repos')
      expect(api).toHaveBeenCalledExactlyOnceWith(context)
      expect(connection).toHaveBeenCalledExactlyOnceWith(context)
      expect(repositories).toHaveBeenCalledExactlyOnceWith(['configured'])
      expect(log).toHaveBeenCalledExactlyOnceWith('a/widget\nb/widget')
    })

    it('should list the repositories of the owners named on the command line', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const context = await invoke(registerRepos, 'repos', '--org', 'a', 'b')
      expect(api).toHaveBeenCalledExactlyOnceWith(context)
      expect(connection).toHaveBeenCalledTimes(0)
      expect(repositories).toHaveBeenCalledExactlyOnceWith(['a', 'b'])
      expect(log).toHaveBeenCalledExactlyOnceWith('a/widget\nb/widget')
    })
  })
})
