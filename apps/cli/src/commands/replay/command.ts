/** @file Translate PR replay arguments into a controlled experiment. */

import { output } from '../../output.js'
import { words } from '../../presentation.js'
import type { Command } from 'commander'
import type { ReviewOptions } from '@commit-fit/domain'
import { paths } from '../../options.js'
import { resolveReview } from '../../config.js'
import { save } from '../../report-store.js'
import { resolve } from 'node:path'

/**
 * Register task replay and its explicit container execution option.
 * @param cli - Root Commander instance.
 */
export function registerReplay(cli: Command) {
  cli
    .command('replay <manifest>')
    .description(
      'Compare historical PR tasks under two guidance sets in isolated trials',
    )
    .option('--provider <name>', 'named model profile')
    .option('--model <id>', 'tool-capable chat model')
    .option('--url <endpoint>', 'OpenAI-compatible API base')
    .option('--key-env <name>', 'credential variable name')
    .option(
      '--allow-remote',
      'allow sending selected source, prompts and guidance to remote HTTPS',
    )
    .option(
      '--allow-docker',
      'allow manifest acceptance commands in local Docker images',
    )
    .action(
      async (
        file: string,
        flags: Partial<ReviewOptions> & { allowDocker?: boolean },
      ) => {
        const { repo, out, settings } = paths(cli)
        const options = resolveReview(settings, flags)
        if (options.provider === 'offline')
          throw Error('Replay requires a tool-capable provider and model')
        const { replay } = await import('@commit-fit/replay')
        const result = await replay(
          repo,
          file,
          settings,
          options,
          flags.allowDocker === true,
        )
        save(out, 'replay.json', JSON.stringify(result, null, 2))
        result.results.forEach((task) => {
          output.write(words(task.id, task.oracle))
          output.table(
            task.trials.map(
              ({
                variant,
                completed,
                acceptance,
                modelCalls,
                toolCalls,
                tokens,
                elapsedMs,
                complexity,
                referenceMatch,
              }) => ({
                variant,
                completed,
                acceptance,
                modelCalls,
                toolCalls,
                tokens,
                elapsedMs,
                complexity,
                referenceMatch,
              }),
            ),
          )
          output.table(task.summary)
          if (task.trials.some((t) => t.acceptance !== 1)) process.exitCode = 2
        })
        output.write(resolve(out, 'replay.json'))
      },
    )
}
