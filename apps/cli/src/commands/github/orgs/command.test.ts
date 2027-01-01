/** @file Test the GitHub orgs subcommand. */

import { afterAll, describe, it, vi, expect } from 'vitest'
import { invoke, registered } from '../session.fixtures.js'

describe('command.ts', async () => {
  const organizations = vi.fn(() => Promise.resolve(['a', 'b']))
  const api = vi.fn(() => ({ organizations }))

  vi.doMock('../session.js', () => ({ api }))

  const { registerOrgs } = await import('./command.js')

  afterAll(() => {
    vi.doUnmock('../session.js')
    vi.resetModules()
  })

  describe('registerOrgs', () => {
    it('should print one organization membership per line', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const context = await invoke(registerOrgs, 'orgs')
      expect(registered(context.group)).toEqual([
        {
          name: 'orgs',
          description: 'List accessible organization memberships',
          flags: [],
        },
      ])
      expect(api).toHaveBeenCalledExactlyOnceWith(context)
      expect(organizations).toHaveBeenCalledExactlyOnceWith()
      expect(log).toHaveBeenCalledExactlyOnceWith('a\nb')
    })

    it('should print nothing when memberships cannot be listed', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      organizations.mockRejectedValueOnce(Error('forbidden'))
      await expect(invoke(registerOrgs, 'orgs')).rejects.toThrow('forbidden')
      expect(log).toHaveBeenCalledTimes(0)
    })
  })
})
