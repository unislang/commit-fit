/** @file Register the portfolio command, which scans the local repositories of a JSON manifest. */

import { dirname, resolve } from 'node:path'
import type { Command } from 'commander'
import { z } from 'zod'
import { repositoryName } from '@commit-fit/domain'
import { readJson } from '../../json-file.js'
import { paths } from '../../options.js'
import {
  publishPortfolio,
  type PortfolioOptions,
} from '../../portfolio-runner.js'
import { limits } from '../scan-limits.js'

const manifest = z.strictObject({
  repositories: z
    .array(z.strictObject({ name: repositoryName, path: z.string().min(1) }))
    .min(1),
})

/**
 * Register the local portfolio scan without initiating authentication.
 * @param cli - Root Commander instance.
 */
export function registerPortfolio(cli: Command) {
  limits(
    cli
      .command('portfolio <manifest>')
      .description('Scan local repositories listed in a JSON manifest'),
  ).action(async (file: string, options: PortfolioOptions) => {
    const data = manifest.parse(readJson(file))
    await publishPortfolio(
      paths(cli),
      data.repositories.map((t) => ({
        name: t.name,
        path: resolve(dirname(file), t.path),
      })),
      options,
    )
  })
}
