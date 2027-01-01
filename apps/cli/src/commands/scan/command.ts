/** @file Register the local scan command and translate its arguments into a repository scan. */

import { type Command, InvalidArgumentError } from 'commander'
import { paths } from '../../options.js'
import { runScan, type ScanOptions } from '../../repository-scan.js'

/**
 * Register single-repository analysis and its review options.
 * @param cli - Root Commander instance.
 */
export function registerScan(cli: Command) {
  cli
    .command('scan')
    .description(
      'Analyze commits reachable from HEAD and build an offline dashboard',
    )
    .option('-n, --limit <count>', 'only the latest N commits', (v) => {
      if (!Number.isSafeInteger(+v) || +v < 1)
        throw new InvalidArgumentError('Use a positive integer')
      return +v
    })
    .option('--provider <name>', 'offline, lmstudio, ollama or a named profile')
    .option(
      '--allow-remote',
      'allow sending patch data to a remote HTTPS model',
    )
    .option('--key-env <name>', 'environment variable containing the API key')
    .option('--model <id>', 'model ID')
    .option('--url <endpoint>', 'OpenAI-compatible API base URL')
    .option('--sbom-file <path>', 'attach a local SPDX 2.x JSON inventory')
    .option('--fail-on <level>', 'exit 2 for findings at or above severity')
    .option(
      '--fail-on-health <level>',
      'exit 2 for health reviews at medium or high severity',
    )
    .option(
      '--evidence <file>',
      'local JSON array of commit-linked external records',
    )
    .option(
      '--replay-report <files...>',
      'local replay JSON files for AI comparisons',
    )
    .action(async (opts: ScanOptions) => {
      const { repo, out, settings } = paths(cli)
      await runScan(repo, out, settings, opts)
    })
}
