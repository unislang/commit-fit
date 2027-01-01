/** @file Test that the GitHub group options reach a real subcommand through Commander. */

import { afterAll, beforeEach, describe, it, vi, expect } from 'vitest'
import { Command } from 'commander'
import { parse } from '../program.fixtures.js'
import { defaults } from '@commit-fit/domain'

describe('command.ts', async () => {
  const status = vi.fn(() => Promise.resolve('octo'))
  const github = vi.fn(() => ({ status }))
  const paths = vi.fn(() => ({ settings: defaults, out: 'out' }))

  vi.doMock('../../github.js', () => ({ github }))
  vi.doMock('../../options.js', () => ({ paths }))

  const { registerGithub } = await import('./command.js')

  beforeEach(() => {
    paths.mockReturnValue({ settings: defaults, out: 'out' })
  })

  afterAll(() => {
    vi.doUnmock('../../github.js')
    vi.doUnmock('../../options.js')
    vi.resetModules()
  })

  describe('registerGithub', () => {
    it('should list the real subcommands in help order', () => {
      // Scenario: the group is registered as the entry point registers it.
      // Expected: help lists the six subcommands in their documented order.
      const cli = new Command()
      registerGithub(cli)
      expect(
        cli.commands.flatMap((group) =>
          group.commands.map((command) => command.name()),
        ),
      ).toEqual(['discover', 'login', 'status', 'orgs', 'repos', 'scan'])
      expect(github).toHaveBeenCalledTimes(0)
    })

    it('should connect with the configured settings when no group option is given', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      const cli = await parse(registerGithub, 'github', 'status')
      expect(paths).toHaveBeenCalledWith(cli)
      expect(github).toHaveBeenCalledExactlyOnceWith(
        defaults.github,
        defaults.cache,
      )
      expect(status).toHaveBeenCalledExactlyOnceWith()
      expect(log).toHaveBeenCalledExactlyOnceWith('octo')
    })

    it('should pass the host and token file flags to the client of a subcommand', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      await parse(
        registerGithub,
        'github',
        '--hostname',
        'example.org',
        '--env-file',
        '.env',
        'status',
      )
      expect(github).toHaveBeenCalledExactlyOnceWith(
        { ...defaults.github, hostname: 'example.org', envFile: '.env' },
        defaults.cache,
      )
      expect(log).toHaveBeenCalledExactlyOnceWith('octo')
    })

    it('should reject a host flag that moves a custom token variable', async () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {})
      paths.mockReturnValue({
        settings: {
          ...defaults,
          github: { ...defaults.github, tokenEnv: 'DEMO_KEY' },
        },
        out: 'out',
      })
      await expect(
        parse(registerGithub, 'github', '--hostname', 'example.org', 'status'),
      ).rejects.toThrow(
        'Set github.hostname in the same config as github.tokenEnv',
      )
      expect(github).toHaveBeenCalledTimes(0)
      expect(status).toHaveBeenCalledTimes(0)
      expect(log).toHaveBeenCalledTimes(0)
    })
  })
})
