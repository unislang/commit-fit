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
  const body = licenseText(root, files)
  if (!body?.trim()) throw Error('Missing bundled license for ' + name)
  return name + '@' + version + '\n\n' + body.trim()
}

/**
 * Join the distributed license files, or fall back to the README's license section.
 * @param root - Installed package directory.
 * @param files - License and notice file names in stable order.
 * @returns License text, or undefined when the README has no license section.
 * @throws When a license file or the README cannot be read.
 */
function licenseText(root: string, files: readonly string[]) {
  return files.length
    ? files.map((file) => readFileSync(join(root, file), 'utf8')).join('\n')
    : readFileSync(join(root, 'README.md'), 'utf8').split(
        /^## License\s*$/im,
      )[1]
}

/**
 * Find the installed package that owns a bundler input.
 * @param input - Path relative to the build directory.
 * @returns Package directory, or undefined for first-party workspace source.
 */
function packageRoot(input: string) {
  const path = resolve(input).replaceAll('\\', '/')
  return /^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(path)?.[1]
}

/**
 * Locate each package from actual bundler inputs, omitting first-party workspace source.
 * @param inputs - Paths relative to the build directory, including nested dependencies.
 * @returns Stable text without local installation paths.
 * @throws If a package is missing its license or includes restricted enterprise code.
 */
export function notices(inputs: readonly string[]) {
  const roots = new Set(
    inputs.map(packageRoot).filter((base) => base !== undefined),
  )
  if ([...roots].some((base) => base.endsWith('/@mastra/core')))
    throw Error('Keep Mastra external to the distribution')
  return [...new Set([...roots].map(attribution))]
    .sort()
    .join('\n\n--------------------\n\n')
}
