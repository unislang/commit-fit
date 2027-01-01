/** @file Test the GitHub login subcommand. */

import { afterAll, describe, it, vi, expect } from 'vitest'
import { invoke, program, registered } from '../session.fixtures.js'

describe('command.ts', async () => {
  const login = vi.fn()
  const api = vi.fn(() => ({ login }))

  vi.doMock('../session.js', () => ({ api }))

  const { registerLogin } = await import('./command.js')

  afterAll(() => {
    vi.doUnmock('../session.js')
    vi.resetModules()
  })

  describe('registerLogin', () => {
    it('should authorize through the client of this invocation', async () => {
      const context = await invoke(registerLogin, 'login')
      expect(registered(context.group)).toEqual([
        {
          name: 'login',
          description: 'Authorize GitHub CLI in the browser',
          flags: [],
        },
      ])
      expect(api).toHaveBeenCalledExactlyOnceWith(context)
      expect(login).toHaveBeenCalledExactlyOnceWith()
    })

    it('should fail when authorization fails', async () => {
      login.mockImplementationOnce(() => {
        throw Error('denied')
      })
      const context = program()
      registerLogin(context)
      await expect(
        context.cli.parseAsync(['github', 'login'], { from: 'user' }),
      ).rejects.toThrow('denied')
      expect(api).toHaveBeenCalledExactlyOnceWith(context)
      expect(login).toHaveBeenCalledExactlyOnceWith()
    })
  })
})
