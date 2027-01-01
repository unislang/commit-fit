/** @file Share a root program runner between the suites of top-level commands. */

import { Command } from 'commander'

/**
 * Register a top-level command on a new root program and run it with user arguments.
 * @param register - Registration function of the command under test.
 * @param args - User arguments, beginning with the command name.
 * @returns The root program after the command completed.
 * @throws If Commander rejects the arguments or the action fails.
 */
export async function parse(
  register: (cli: Command) => void,
  ...args: string[]
) {
  const cli = new Command().exitOverride()
  register(cli)
  await cli.parseAsync(args, { from: 'user' })
  return cli
}
