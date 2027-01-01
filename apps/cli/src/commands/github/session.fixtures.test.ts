/** @file Test the shared GitHub group, command runner and inventory. */

import { describe, expect, it, vi } from 'vitest'
import { githubInventorySchema } from '@commit-fit/domain'
import type { GithubContext } from './session.js'
import { inventory, invoke, program, registered } from './session.fixtures.js'

describe('session.fixtures.ts', () => {
  describe('inventory', () => {
    it('should describe one repository without gaps', () => {
      expect(githubInventorySchema.parse(inventory)).toEqual(inventory)
      expect(inventory.repositories.map((entry) => entry.name)).toEqual([
        'a/widget',
      ])
      expect(inventory.gaps).toEqual([])
    })
  })

  describe('program', () => {
    it('should nest an empty GitHub group under a new root program', () => {
      const context = program()
      expect(context.cli.commands).toEqual([context.group])
      expect(context.group.name()).toBe('github')
      expect(context.group.commands).toEqual([])
    })
  })

  describe('registered', () => {
    it('should list nothing for an empty group', () => {
      expect(registered(program().group)).toEqual([])
    })

    it('should summarize each subcommand in registration order', () => {
      const { group } = program()
      group.command('first').description('One').option('--org <owners...>')
      group.command('second [names...]').option('-n, --limit <count>')
      expect(registered(group)).toEqual([
        { name: 'first', description: 'One', flags: ['--org <owners...>'] },
        { name: 'second', description: '', flags: ['-n, --limit <count>'] },
      ])
    })
  })

  describe('invoke', () => {
    it('should register the subcommand and run it with the arguments', async () => {
      const action = vi.fn()
      const register = vi.fn((context: GithubContext) => {
        context.group.command('probe [values...]').action(action)
      })
      const context = await invoke(register, 'probe', 'a', 'b')
      expect(register).toHaveBeenCalledExactlyOnceWith(context)
      expect(action).toHaveBeenCalledExactlyOnceWith(
        ['a', 'b'],
        {},
        context.group.commands[0],
      )
    })

    it('should reject arguments that no subcommand accepts', async () => {
      const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
      const register = vi.fn()
      await expect(invoke(register, 'missing')).rejects.toThrow(
        'too many arguments',
      )
      expect(register).toHaveBeenCalledTimes(1)
      expect(stderr).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('too many arguments'),
      )
    })
  })
})
