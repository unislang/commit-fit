/** @file Build the local CLI and stage only the executable, templates and distribution metadata. */
import { build } from 'esbuild'
import {
  copyFileSync,
  chmodSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { z } from 'zod'
import { notices } from '../../../scripts/notices.js'

const { dependencies, ...metadata } = z
  .object({
    name: z.string(),
    version: z.string(),
    type: z.literal('module'),
    author: z.string(),
    description: z.string(),
    keywords: z.array(z.string()),
    license: z.literal('SEE LICENSE IN LICENSE'),
    repository: z.object({ type: z.literal('git'), url: z.string() }),
    engines: z.object({ node: z.string() }),
    bin: z.object({ 'commit-fit': z.literal('./dist/index.js') }),
    dependencies: z.object({
      '@mastra/core': z.string(),
      '@ai-sdk/openai-compatible': z.string(),
      ai: z.string(),
    }),
  })
  .parse(JSON.parse(readFileSync('package.json', 'utf8')))
const result = await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  splitting: true,
  metafile: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outdir: 'dist',
  external: Object.keys(dependencies),
  legalComments: 'inline',
  banner: {
    // Bundled CommonJS dependencies load Node built-ins such as vm.
    js: `/*! Commit Fit · Copyright © 2026 Robert Lindley · See LICENSE */
import { createRequire as commitFitRequire } from 'node:module'
const require = commitFitRequire(import.meta.url);`,
  },
})
const dashboard = import.meta.resolve('@commit-fit/dashboard')
copyFileSync(new URL('./dashboard.html', dashboard), 'dist/dashboard.html')
copyFileSync('../../LICENSE', 'dist/LICENSE')
chmodSync('dist/index.js', 0o755)
const release = '../../dist/package/'
mkdirSync(release + 'dist', { recursive: true })
const files = [
  ...Object.keys(result.metafile.outputs),
  'dist/dashboard.html',
  'dist/LICENSE',
]
for (const path of files) copyFileSync(path, release + path)
chmodSync(release + 'dist/index.js', 0o755)
copyFileSync('README.md', release + 'README.md')
copyFileSync('../../LICENSE', release + 'LICENSE')
const credits = [
  'Third-party components bundled with Commit Fit',
  notices(Object.keys(result.metafile.inputs)),
  readFileSync(new URL('./THIRD-PARTY-NOTICES.txt', dashboard), 'utf8'),
].join('\n\n')
writeFileSync(release + 'THIRD-PARTY-NOTICES.txt', credits)
const manifest = {
  ...metadata,
  optionalDependencies: Object.fromEntries(
    Object.entries(dependencies).map(([name, range]) => [
      name,
      range.replace(/^\^/, ''),
    ]),
  ),
  files: [...files, 'THIRD-PARTY-NOTICES.txt'],
}
writeFileSync(
  release + 'package.json',
  JSON.stringify(manifest, null, 2) + '\n',
)
