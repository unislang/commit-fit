/** @file Declare the health, inference and history options shared by multi-repository scans. */

import type { Command } from 'commander'
import { z } from 'zod'

/**
 * Offer the same health, inference and history options for each scan mode.
 * @param command - Scan subcommand being configured.
 * @returns The extended subcommand.
 */
export function limits(command: Command) {
  return command
    .option(
      '--fail-on-health <level>',
      'exit 2 for health reviews at medium or high severity',
    )
    .option('--provider <name>', 'review profile for all repositories')
    .option('-n, --limit <count>', 'maximum commits per repository', (value) =>
      z.coerce.number().int().positive().parse(value),
    )
}
