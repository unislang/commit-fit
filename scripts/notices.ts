/** @file Preserve upstream copyright, license and notice text from bundled dependencies. */
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { z } from 'zod'

/**
 * Read a dependency's distributed licenses, including projects that publish terms in their README.
 * @param root - Installed package directory.
 * @returns Package identity and applicable notices.
 * @throws When metadata or the supplied license text is unavailable.
 */
function attribution(root: string) {
  const { name, version } = z
    .object({ name: z.string(), version: z.string() })
    .parse(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')))
  const files = readdirSync(root, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        /^(?:licen[cs]e|notice|copying|copyrightnotice)(?:[.-]|$)/i.test(
          entry.name,
        ),
    )
    .map((entry) => entry.name)
    .sort()
  const body = files.length
    ? files.map((file) => readFileSync(join(root, file), 'utf8')).join('\n')
    : readFileSync(join(root, 'README.md'), 'utf8').split(
        /^## License\s*$/im,
      )[1]
  if (!body?.trim()) throw Error('Missing bundled license for ' + name)
  return name + '@' + version + '\n\n' + body.trim()
}

/**
 * Locate each package from actual bundler inputs, omitting first-party workspace source.
 * @param inputs - Paths relative to the build directory, including nested dependencies.
 * @returns Stable text without local installation paths.
 * @throws If a package is missing its license or includes restricted enterprise code.
 */
export function notices(inputs: readonly string[]) {
  const roots = new Set<string>()
  for (const input of inputs) {
    const path = resolve(input).replaceAll('\\', '/')
    const base = /^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(path)?.[1]
    if (!base) continue
    if (base.endsWith('/@mastra/core'))
      throw Error('Keep Mastra external to the distribution')
    roots.add(base)
  }
  return [...new Set([...roots].map(attribution))]
    .sort()
    .join('\n\n--------------------\n\n')
}
