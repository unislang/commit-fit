/** @file Bundle the browser entry and embed assets into the standalone report template. */

import { build } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { notices } from '../../../scripts/notices.js'
/** Bundle settings the worker and the page share, so both target the same browsers. */
const browser = {
  bundle: true,
  write: false,
  metafile: true,
  platform: 'browser',
  target: 'es2022',
  minify: true,
} as const
const worker = await build({
  ...browser,
  entryPoints: ['src/browser/role-entry.ts'],
})
const source = worker.outputFiles[0]?.text
if (!source || /<\/script/i.test(source)) throw Error('Invalid worker bundle')
const result = await build({
  ...browser,
  define: { __ROLE_WORKER__: JSON.stringify(source) },
  entryPoints: ['src/browser/main.ts'],
  legalComments: 'inline',
})
const script = result.outputFiles[0]?.text
if (!script || /<\/script/i.test(script))
  throw Error('Invalid dashboard bundle')
const markup = readFileSync('src/browser/index.html', 'utf8')
const styles = readFileSync('src/browser/styles.css', 'utf8')
const terms = readFileSync('../../LICENSE', 'utf8')
const credits = notices([
  ...Object.keys(worker.metafile.inputs),
  ...Object.keys(result.metafile.inputs),
])
const template = markup
  .replace('__LICENSE_TEXT__', () => Buffer.from(terms).toString('base64'))
  .replace('__VENDOR_NOTICES__', () => Buffer.from(credits).toString('base64'))
  .replace('__APP_CSS__', () => styles)
  .replace('__APP_JS__', () => script)
if (!template.includes('__REPORT_JSON__'))
  throw Error('Missing report placeholder')
mkdirSync('dist', { recursive: true })
writeFileSync('dist/dashboard.html', template)
writeFileSync('dist/THIRD-PARTY-NOTICES.txt', credits)
