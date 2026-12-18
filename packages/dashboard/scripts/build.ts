/** @file Bundle the browser entry and embed assets into the standalone report template. */

import { build } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const result = await build({
  entryPoints: ['src/browser/main.ts'],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
})
const script = result.outputFiles[0]?.text
if (!script || /<\/script/i.test(script))
  throw Error('Invalid dashboard bundle')
const markup = readFileSync('src/browser/index.html', 'utf8')
const styles = readFileSync('src/browser/styles.css', 'utf8')
const template = markup
  .replace('__APP_CSS__', () => styles)
  .replace('__APP_JS__', () => script)
if (!template.includes('__REPORT_JSON__'))
  throw Error('Missing report placeholder')
mkdirSync('dist', { recursive: true })
writeFileSync('dist/dashboard.html', template)
