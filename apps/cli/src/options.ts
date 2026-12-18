/** @file Resolve shared command paths independently of individual subcommands. */

import { loadSettings } from './config.js'
import type { Command } from 'commander'
/**
 * Apply command and environment precedence to the output directory.
 * @param command - Commander instance carrying global options.
 * @returns Repository path, report destination and settings.
 * @throws If the configuration is invalid.
 */
export function paths(command: Command) {
  const opts = command.opts<{ repo: string; out?: string; config?: string }>()
  const settings = loadSettings(opts.config)
  return {
    repo: opts.repo,
    out: opts.out ?? process.env.COMMIT_FIT_OUT ?? settings.out,
    settings,
  }
}
