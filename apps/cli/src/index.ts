#!/usr/bin/env node
/** @file Start the command-line application and route errors to the process exit status. */

import { paths } from './options.js'
import { presets, inferenceDefaults } from '@commit-fit/domain'
import { Command } from 'commander'
import { clean } from '@commit-fit/analysis'
import { registerScan } from './commands/scan.js'
import { registerPortfolio } from './commands/portfolio.js'
import { registerQuery } from './commands/query.js'
import { registerRewrite } from './commands/rewrite.js'
import { registerReplay } from './commands/replay.js'
const cli = new Command()
  .name('commit-fit')
  .version('1.0.0')
  .description('Review Git history and plan conventional titles')
  .option('-r, --repo <path>', 'repository directory', '.')
  .option(
    '-o, --out <path>',
    'report directory (relative to current directory)',
  )

cli.option('--config <file>', 'trusted JSON settings file')
cli
  .command('config')
  .description('Print validated file settings with defaults as JSON')
  .action(() => {
    const { settings } = paths(cli)
    const providers = Object.fromEntries(
      [...new Set([...presets.keys(), ...Object.keys(settings.providers)])].map(
        (name) => [
          name,
          {
            ...inferenceDefaults,
            url: presets.get(name),
            ...settings.providers[name],
          },
        ],
      ),
    )
    console.log(JSON.stringify({ ...settings, providers }, null, 2))
  })
registerScan(cli)
registerPortfolio(cli)
registerReplay(cli)
registerQuery(cli)
registerRewrite(cli)
await cli.parseAsync().catch((e: unknown) => {
  console.error(clean(e instanceof Error ? e.message : 'Unexpected failure'))
  process.exitCode = 1
})
