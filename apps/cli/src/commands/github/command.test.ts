/** @file Test the GitHub command group and the context it hands to its subcommands. */

import { afterAll, describe, it, vi, expect } from 'vitest'
import { Command } from 'commander'

describe('command.ts', async () => {
  const registrations = {
    registerDiscover: vi.fn(),
    registerLogin: vi.fn(),
    registerStatus: vi.fn(),
    registerOrgs: vi.fn(),
    registerRepos: vi.fn(),
    registerGithubScan: vi.fn(),
  }
  const barrels = ['discover', 'login', 'status', 'orgs', 'repos', 'scan'].map(
    (name) => `./${name}/index.js`,
  )

  for (const barrel of barrels) vi.doMock(barrel, () => registrations)

  const { registerGithub } = await import('./command.js')

  afterAll(() => {
    barrels.forEach((barrel) => {
      vi.doUnmock(barrel)
    })
    vi.resetModules()
  })

  describe('registerGithub', () => {
    it('should register one group with its host and token file options', () => {
      const cli = new Command()
      registerGithub(cli)
      expect(
        cli.commands.map((group) => [group.name(), group.description()]),
      ).toEqual([['github', 'Connect with GitHub via GitHub CLI']])
      expect(
        cli.commands.flatMap((group) =>
          group.options.map((option) => [option.flags, option.description]),
        ),
      ).toEqual([
        ['--hostname <host>', 'GitHub host'],
        [
          '--env-file <file>',
          'GitHub token file, relative to working directory',
        ],
      ])
    })

    it('should hand every subcommand the same program and group in help order', () => {
      const cli = new Command()
      registerGithub(cli)
      const context = { cli, group: cli.commands[0] }
      const registers = Object.values(registrations)
      for (const register of registers)
        expect(register).toHaveBeenCalledExactlyOnceWith(context)
      const order = registers.flatMap(
        (register) => register.mock.invocationCallOrder,
      )
      expect(order).toHaveLength(6)
      expect(order).toEqual(order.toSorted((a, b) => a - b))
    })
  })
})
