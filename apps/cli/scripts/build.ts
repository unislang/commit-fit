/** @file Bundle the CLI entry point and make the output executable. */

import { build } from 'esbuild'
import { copyFileSync, chmodSync } from 'node:fs'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
const { dependencies } = z
  .object({ dependencies: z.record(z.string(), z.string()) })
  .parse(JSON.parse(readFileSync('package.json', 'utf8')))
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outdir: 'dist',
  external: Object.keys(dependencies),
})
copyFileSync(
  new URL('./dashboard.html', import.meta.resolve('@commit-fit/dashboard')),
  'dist/dashboard.html',
)
chmodSync('dist/index.js', 0o755)
