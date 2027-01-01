/** @file Share a bare GitHub group, a command runner, a help summary and an inventory between the GitHub command suites. */

import { Command } from 'commander'
import { githubInventorySchema } from '@commit-fit/domain'
import type { GithubContext } from './session.js'

/** Inventory of one visible repository without coverage gaps. */
export const inventory = githubInventorySchema.parse({
  schemaVersion: 1,
  account: 'octo',
  hostname: 'github.com',
  owners: ['a'],
  generated: '2026-01-01T00:00:00.000Z',
  gaps: [],
  repositories: [
    {
      name: 'a/widget',
      id: 'a',
      ownerId: '1',
      branch: 'main',
      archived: false,
      disabled: false,
      private: false,
      fork: false,
    },
  ],
})

/**
 * Summarize the subcommands that a group holds, as its help lists them.
 * @param group - GitHub group after registration.
 * @returns Name, description and option flags of each subcommand in order.
 */
export function registered(group: Command) {
  return group.commands.map((command) => ({
    name: command.name(),
    description: command.description(),
    flags: command.options.map((option) => option.flags),
  }))
}

/**
 * Build a root program with an empty GitHub group that rejects instead of exiting.
 * @returns The program and its group, as the subcommands receive them.
 */
export function program(): GithubContext {
  const cli = new Command().exitOverride()
  return { cli, group: cli.command('github') }
}

/**
 * Register one subcommand on a bare GitHub group and run it with user arguments.
 * @param register - Registration function of the subcommand under test.
 * @param args - Arguments that follow `github`.
 * @returns The program and group that the subcommand was registered with.
 * @throws If Commander rejects the arguments or the action fails.
 */
export async function invoke(
  register: (context: GithubContext) => void,
  ...args: string[]
) {
  const context = program()
  register(context)
  await context.cli.parseAsync(['github', ...args], { from: 'user' })
  return context
}
