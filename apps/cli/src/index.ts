#!/usr/bin/env node
/** @file Start the command-line application and route errors to the process exit status. */

import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { paths } from './options.js'
import { presets, inferenceDefaults } from '@commit-fit/domain'
import { Command } from 'commander'
import { logger, LogLevel } from './logger.js'
import { output } from './output.js'
import { registerScan } from './commands/scan/index.js'
import { registerPortfolio } from './commands/portfolio/index.js'
import { registerGithub } from './commands/github/index.js'
import { registerImpact } from './commands/impact/index.js'
import { registerQuery } from './commands/query/index.js'
import { registerRewrite } from './commands/rewrite/index.js'
import { registerReplay } from './commands/replay/index.js'
import { registerVerify } from './commands/verify/index.js'
const metadata = z
  .object({ version: z.string(), description: z.string() })
  .parse(
    JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ),
  )
const cli = new Command()
  .name('commit-fit')
  .version(metadata.version)
  .description(metadata.description)
  .showSuggestionAfterError()
  .configureOutput({
    /**
     * Keep Commander validation errors on the configured diagnostic channel.
     * @param message - Commander error with optional usage guidance.
     */
    outputError(message) {
      logger.log(LogLevel.Error, message, { component: 'commander' })
    },
  })
  .addHelpText(
    'after',
    `
Quick start
  commit-fit scan --limit 100          Review recent local commits
  commit-fit query --priorities        Inspect the saved findings
  commit-fit --repo ../service --out ./review scan

Open .commit-fit/index.html in a browser. Local scans need Git and no login.
Use a separate --out directory per repository. Reports contain repository data.

Copyright © 2026 Robert Lindley
Personal, noncommercial use only. Organizational use requires a written license.
Run commit-fit license for the full terms.`,
  )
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
    output.json({ ...settings, providers })
  })
cli
  .command('license')
  .description('Print personal use and commercial licensing terms')
  .action(() => {
    output.write(
      readFileSync(
        new URL('../dist/LICENSE', import.meta.url),
        'utf8',
      ).trimEnd(),
    )
  })
registerScan(cli)
registerPortfolio(cli)
registerGithub(cli)
registerReplay(cli)
registerQuery(cli)
registerImpact(cli)
registerRewrite(cli)
registerVerify(cli)
await cli
  .parseAsync(
    process.argv.length === 2 ? [...process.argv, '--help'] : process.argv,
  )
  .catch((e: unknown) => {
    const message = e instanceof Error ? e.message : 'Unexpected failure'
    logger.log(
      LogLevel.Error,
      /^Cannot find package '(?:@mastra\/core|@ai-sdk\/openai-compatible|ai)'/.test(
        message,
      )
        ? 'AI support is unavailable. Reinstall Commit Fit with npm --include=optional or use scan --provider offline.'
        : message,
      { component: 'cli' },
    )
    process.exitCode = 1
  })
