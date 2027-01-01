/** @file Test the root program runner shared by command suites. */

import { describe, expect, it, vi } from 'vitest'
import type { Command } from 'commander'
import { parse } from './program.fixtures.js'

describe('program.fixtures.ts', () => {
  describe('parse', () => {
    it('should register the command on a new program and run it with the arguments', async () => {
      const action = vi.fn()
      const register = vi.fn((cli: Command) => {
        cli.command('probe [values...]').action(action)
      })
      const cli = await parse(register, 'probe', 'a', 'b')
      expect(register).toHaveBeenCalledExactlyOnceWith(cli)
      expect(cli.commands.map((command) => command.name())).toEqual(['probe'])
      expect(action).toHaveBeenCalledExactlyOnceWith(
        ['a', 'b'],
        {},
        cli.commands[0],
      )
    })

    it('should reject when the action of the command fails', async () => {
      const action = vi.fn(() => Promise.reject(Error('failed')))
      await expect(
        parse((cli) => cli.command('probe').action(action), 'probe'),
      ).rejects.toThrow('failed')
      expect(action).toHaveBeenCalledTimes(1)
    })
  })
})
