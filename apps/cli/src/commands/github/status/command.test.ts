/** @file Test the GitHub status subcommand. */

import { afterAll, describe, it, vi, expect } from 'vitest'
import { invoke, registered } from '../session.fixtures.js'

describe('command.ts', async () => {
  const status = vi.fn(() => Promise.resolve('octo'))
  const api = vi.fn(() => ({ status }))

  vi.doMock('../session.js', () => ({ api }))

  const { registerStatus } = await import('./command.js')

  afterAll(() => {
    vi.doUnmock('../session.js')
    vi.resetModules()
  })

  describe('registerStatus', () => {
    it('should print the login of the active account', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const context = await invoke(registerStatus, 'status')
      expect(registered(context.group)).toEqual([
        {
          name: 'status',
          description: 'Print the current GitHub login',
          flags: [],
        },
      ])
      expect(api).toHaveBeenCalledExactlyOnceWith(context)
      expect(status).toHaveBeenCalledExactlyOnceWith()
      expect(log).toHaveBeenCalledExactlyOnceWith('octo')
    })

    it('should print nothing when the account lookup fails', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      status.mockRejectedValueOnce(Error('signed out'))
      await expect(invoke(registerStatus, 'status')).rejects.toThrow(
        'signed out',
      )
      expect(log).toHaveBeenCalledTimes(0)
    })
  })
})
