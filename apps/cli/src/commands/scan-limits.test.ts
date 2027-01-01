/** @file Test the options shared by multi-repository scans. */

import { describe, expect, it } from 'vitest'
import { Command } from 'commander'
import { limits } from './scan-limits.js'

describe('scan-limits.ts', () => {
  describe('limits', () => {
    it('should add the health, provider and limit options to the same command', () => {
      const command = new Command('scan')
      expect(limits(command)).toBe(command)
      expect(
        command.options.map((option) => [option.flags, option.description]),
      ).toEqual([
        [
          '--fail-on-health <level>',
          'exit 2 for health reviews at medium or high severity',
        ],
        ['--provider <name>', 'review profile for all repositories'],
        ['-n, --limit <count>', 'maximum commits per repository'],
      ])
    })

    it('should read the limit as a number and pass the other values through', () => {
      const command = limits(new Command('scan').exitOverride())
      command.parse(
        ['-n', '10', '--provider', 'offline', '--fail-on-health', 'high'],
        { from: 'user' },
      )
      expect(command.opts()).toEqual({
        limit: 10,
        provider: 'offline',
        failOnHealth: 'high',
      })
    })

    it.each(['0', '-1', '1.5', 'many'])(
      'should reject a limit of %s',
      (value) => {
        const command = limits(new Command('scan').exitOverride())
        expect(() =>
          command.parse(['--limit', value], { from: 'user' }),
        ).toThrow()
        expect(command.opts()).toEqual({})
      },
    )
  })
})
